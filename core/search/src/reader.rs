//! Steps 1 to 7 of SPEC "Answering a question" (formulas: ADR-005; values: `settings.json`).

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Instant;

use anyhow::{Result, bail, ensure};
use common::analyzer::Analyzer;
use common::lists::Lists;
use common::model::{DIMS, Device, Model};
use parts::codes::keep_nearest;
use parts::first::First;
use rayon::prelude::*;
use regex::Regex;
use serde::Serialize;

use crate::question::{nospace, years};
use crate::settings::Settings;
use crate::store::{Found, Nearest, Store, Word};

static NAME_SEP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\-_/\.]+").unwrap());

/// Documents whose names and passages are asked for at once. More than one round is seldom needed.
const DOCUMENTS_AT_ONCE: usize = 64;

struct Project {
    number: u32,
    id: i64,
    name: String,
    terms: HashSet<String>,
    strings: Vec<String>,
}

/// What reads a question, the same for all versions of the data that were made with the model.
pub struct Language {
    analyzer: Arc<Analyzer>,
    model: Mutex<Option<Model>>,
}

impl Language {
    pub fn new(analyzer: Arc<Analyzer>) -> Language {
        Language { analyzer, model: Mutex::default() }
    }

    /// Before that, questions are searched by their words alone.
    pub fn take_model(&self, model: Model) {
        *self.model.lock().unwrap() = Some(model);
    }

    fn vector(&self, question: &str) -> Result<Option<Vec<f32>>> {
        let mut model = self.model.lock().unwrap();
        let Some(model) = model.as_mut() else { return Ok(None) };
        let v = model.embed(&[question])?.concat();
        ensure!(v.len() == DIMS, "wrong embedding dimensions");
        Ok(Some(v))
    }
}

/// The meaning model as a question uses it.
pub fn load_model(model_file: &Path, tokenizer_file: &Path) -> Result<Model> {
    Model::load(model_file, tokenizer_file, 4, Device::Cpu)
}

/// One version of the data as the search holds it. Passages, texts and documents go by their numbers.
pub struct Reader<S: Store + ?Sized = dyn Store> {
    pub store: Box<S>,
    language: Arc<Language>,
    first: Arc<First>,
    /// The texts of a passage, and the live documents of a text.
    texts: Lists,
    copies: Lists,
    /// How many documents hold a passage.
    p_places: Vec<u32>,
    /// Words of a document: its name, folder and first line, and those of its passages.
    d_words: Vec<u32>,
    /// By project id.
    projects: Vec<Project>,
    name_idf: HashMap<String, f64>,
    pub settings: Settings,
    pub read_up_to: String,
}

/// A passage handed to the AI.
#[derive(Debug, Clone, Serialize)]
pub struct Picked {
    pub doc_id: i64,
    pub document: u32,
    pub passage: u32,
    /// Its place in the document, counted in passages from 0.
    pub position: usize,
    pub text: String,
}

/// What the AI reads in place of a passage it already has from the source `label`.
pub fn same_passage(label: &str) -> String {
    format!("(the same passage as in {label})")
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct Timings {
    pub analyse_ms: f64,
    pub project_ms: f64,
    pub words_ms: f64,
    pub embed_ms: f64,
    pub meaning_ms: f64,
    pub pick_ms: f64,
    pub total_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchResult {
    /// ADR-005's warning to the answer call. Never a ranking filter.
    pub weak_match: bool,
    /// The meaning model was not there yet.
    pub words_only: bool,
    /// Documents in the fused order, copies shown once.
    pub ranked: Vec<u32>,
    /// Passages handed to the AI, in reading order.
    pub picked: Vec<Picked>,
    /// By document id: the line in front of its passages.
    pub headers: HashMap<i64, String>,
    /// Characters the AI reads: passages with their header lines, and project facts.
    pub chars: usize,
    /// The project the question names, with its facts, when step 2 finds one.
    pub project_facts: Option<String>,
    /// The word list and the meaning list before fusion (documents, copies shown once), and the
    /// project step's best project with its score: kept for diagnosis.
    pub word_list: Vec<u32>,
    pub meaning_list: Vec<u32>,
    pub top_project: Option<(i64, f64)>,
    /// By document id: its next best passages not handed over (for the AI's one request for more).
    pub next: HashMap<i64, Vec<u32>>,
    pub timings: Timings,
}

impl<S: Store + ?Sized> Reader<S> {
    pub fn open(mut store: Box<S>, language: Arc<Language>, settings: Settings) -> Result<Reader<S>> {
        let outline = store.outline()?;
        let analyzer = &language.analyzer;
        if outline.analyzer != analyzer.version() {
            bail!("database was built with Kiwi {}, this reader has {}", outline.analyzer, analyzer.version());
        }

        // the names of the projects for step 2
        let project = |mut p: crate::store::Project| -> Result<Project> {
            let terms = analyzer.terms(&NAME_SEP.replace_all(&p.names.join(" / "), " "))?.into_iter().map(|t| t.form).collect();
            let strings = p.names.iter().map(|n| nospace(n)).filter(|s| s.chars().count() >= 3).collect();
            Ok(Project { number: p.number, id: p.id, name: p.names.swap_remove(0), terms, strings })
        };
        let projects: Vec<Project> = outline.projects.into_iter().map(project).collect::<Result<_>>()?;
        let n = projects.len() as f64;
        let mut df: HashMap<String, f64> = HashMap::new();
        for p in &projects {
            for t in &p.terms {
                *df.entry(t.clone()).or_default() += 1.0;
            }
        }
        let name_idf = df.into_iter().map(|(t, d)| (t, (1.0 + (n - d + 0.5) / (d + 0.5)).ln())).collect();

        let first = outline.first;
        let documents = &first.documents;
        let texts = first.texts.turned(first.words.len());
        let live = documents.text.iter().zip(0..).filter(|&(_, d)| documents.live[d as usize]);
        let copies = Lists::new(first.texts.rows(), live.map(|(&t, d)| (t, d)));

        // how long each document is, in words, for the word scores
        let mut p_places = vec![0u32; first.words.len()];
        let mut t_words = vec![0u32; first.texts.rows()];
        for (t, words) in t_words.iter_mut().enumerate() {
            for &p in first.texts.row(t) {
                *words += first.words[p as usize] as u32;
                p_places[p as usize] += copies.row(t).len() as u32;
            }
        }
        let d_words = documents.text.iter().zip(&first.names_words).map(|(&t, own)| t_words[t as usize] + own).collect();
        Ok(Reader { store, language, first, texts, copies, p_places, d_words, projects, name_idf, settings, read_up_to: outline.read_up_to })
    }

    /// Whether the meaning model is there.
    pub fn knows_meaning(&self) -> bool {
        self.language.model.lock().unwrap().is_some()
    }

    /// The whole text of a document.
    pub fn document_text(&self, document: u32) -> Result<String> {
        Ok(self.store.texts(self.passages(document))?.concat())
    }

    /// The passages of a document in order.
    fn passages(&self, document: u32) -> &[u32] {
        self.first.texts.row(self.first.documents.text[document as usize] as usize)
    }

    /// The order of documents with equal scores.
    fn before(&self, a: u32, b: u32) -> Ordering {
        let order = &self.first.documents.order;
        order[a as usize].cmp(&order[b as usize]).then(a.cmp(&b))
    }

    pub fn search(&self, question: &str, this_year: i32) -> Result<SearchResult> {
        self.search_wider(question, &[], this_year)
    }

    /// The search with other words for the question added to the word list at a lower weight
    /// (the retry of SPEC "Settings of the search").
    pub fn search_wider(&self, question: &str, other_words: &[String], this_year: i32) -> Result<SearchResult> {
        let s = &self.settings;
        let t0 = Instant::now();
        let mut tm = Timings::default();

        // 1. read the question
        let (u, g) = self.question_terms(question)?;
        let mut extra: Vec<String> = Vec::new();
        for w in other_words {
            for t in self.language.analyzer.terms(w)? {
                if !u.contains(&t.form) && !extra.contains(&t.form) {
                    extra.push(t.form);
                }
            }
        }
        let ys = years(question, this_year);
        tm.analyse_ms = ms(t0);

        // 2. find the project
        let t = Instant::now();
        let qn = nospace(question);
        let ps: Vec<f64> = self
            .projects
            .iter()
            .map(|p| {
                let mut v: f64 = u.iter().filter(|t| p.terms.contains(*t)).map(|t| self.name_idf.get(t).copied().unwrap_or(0.0)).sum();
                if let Some(x) = p.strings.iter().find(|x| qn.contains(x.as_str())) {
                    v += 6.0 + 0.5 * x.chars().count() as f64;
                }
                v
            })
            .collect();
        // by the number that documents name, 0 for none
        let mut by_number = vec![0.0; 1 + self.projects.iter().map(|p| p.number as usize).max().unwrap_or(0)];
        self.projects.iter().zip(&ps).for_each(|(p, v)| by_number[p.number as usize] = *v);
        let documents = &self.first.documents;
        let pscore = |d: u32| by_number[documents.project[d as usize] as usize];
        let ymatch = |d: u32| ys.contains(&(documents.year[d as usize] as i32));
        tm.project_ms = ms(t);

        // 3. word list
        let t = Instant::now();
        let mut word: Vec<u32> = Vec::new();
        let mut pass_lex: Vec<f64> = Vec::new();
        if !u.is_empty() || !g.is_empty() {
            let words: Vec<Word> = u
                .iter()
                .map(|form| Word { form, bigram: false, extra: false })
                .chain(g.iter().map(|form| Word { form, bigram: true, extra: false }))
                .chain(extra.iter().map(|form| Word { form, bigram: false, extra: true }))
                .collect();
            let (mut sd, lex) = self.word_scores(&words)?;
            pass_lex = lex;
            let mut top: Vec<(f64, u32)> = pass_lex.iter().copied().zip(0..).filter(|(v, _)| *v > 0.0).collect();
            keep_nearest(&mut top, s.passage_candidates_words);
            for (d, v) in self.best_of_documents(&top) {
                sd[d as usize] += s.weight_best_passage * v;
            }
            let mut scored: Vec<(u32, f64)> = (0..)
                .zip(sd)
                .filter(|&(_, v)| v > 0.0)
                .map(|(d, v)| (d, v + s.project_lift_words * pscore(d) + if ymatch(d) { s.year_bonus_words } else { 0.0 }))
                .collect();
            scored.sort_by(|a, b| b.1.total_cmp(&a.1).then(self.before(a.0, b.0)));
            word = self.fold(scored.into_iter().map(|x| x.0), s.word_list_documents);
        }
        tm.words_ms = ms(t);

        // 4. meaning list
        let t = Instant::now();
        let qv = self.language.vector(question)?;
        tm.embed_ms = ms(t);
        let t = Instant::now();
        let nearest = qv.as_ref().map(|qv| self.store.nearest(qv, &self.p_places, s)).transpose()?.unwrap_or_default();
        let mut v: Vec<(f64, u32)> = self
            .best_of_documents(&nearest.best)
            .into_iter()
            .map(|(d, c)| {
                let mut x = c + s.project_lift_meaning * pscore(d).min(30.0) / 30.0;
                if ymatch(d) {
                    x += s.year_bonus_meaning_share * s.project_lift_meaning;
                }
                (x, d)
            })
            .collect();
        v.sort_by(|a, b| b.0.total_cmp(&a.0).then(self.before(a.1, b.1)));
        let meaning = self.fold(v.into_iter().map(|x| x.1), s.meaning_list_documents);
        tm.meaning_ms = ms(t);

        // 5. fuse
        let mut f: HashMap<u32, f64> = HashMap::new();
        for list in [&word, &meaning] {
            for (r, &d) in list.iter().enumerate() {
                *f.entry(d).or_default() += 1.0 / (s.fusion_constant + r as f64 + 1.0);
            }
        }
        let mut fused: Vec<(u32, f64)> = f.into_iter().collect();
        fused.sort_by(|a, b| b.1.total_cmp(&a.1).then(self.before(a.0, b.0)));
        let ranked = self.fold(fused.into_iter().map(|x| x.0), usize::MAX);

        // 7. pick passages until the reading budget is full
        let t = Instant::now();
        let (mut picked, mut headers, mut next) = (Vec::new(), HashMap::new(), HashMap::new());
        let mut used = 0usize;
        // a passage that several documents share is read once; the others only name that source
        let mut given: HashSet<u32> = HashSet::new();
        'docs: for (batch, documents) in ranked.chunks(DOCUMENTS_AT_ONCE).enumerate() {
            let orders = self.passage_orders(documents, qv.as_deref(), &pass_lex, &nearest)?;
            let chosen: Vec<Vec<usize>> = (batch * DOCUMENTS_AT_ONCE..)
                .zip(documents)
                .zip(&orders)
                .map(|((rank, &d), order)| {
                    let take = if rank < s.first_documents { s.first_documents_passages } else { s.passages_per_document };
                    choose(order, take, s.neighbours, self.passages(d).len())
                })
                .collect();
            let passages = documents.iter().map(|&d| self.passages(d));
            let wanted: Vec<u32> = passages.zip(&chosen).flat_map(|(passages, at)| at.iter().map(|&i| passages[i])).collect();
            let mut texts = self.store.texts(&wanted)?.into_iter();
            for (((&document, order), chosen), name) in documents.iter().zip(&orders).zip(&chosen).zip(self.store.names(documents)?) {
                let passages = self.passages(document);
                let project = self.project_of(document).map_or("-", |p| p.name.as_str());
                let header = format!("[{project}] {} {}\n", name.file, name.date.as_deref().unwrap_or("-"));
                let mut first_of_doc = true;
                let more = order.iter().filter(|p| !chosen.contains(p)).take(s.more_passages_per_document);
                next.insert(name.doc_id, more.map(|&at| passages[at]).collect());
                for &position in chosen {
                    let (passage, text) = (passages[position], texts.next().unwrap().trim().to_string());
                    // the header line is counted once per document
                    let read = if given.contains(&passage) { same_passage("S00") } else { text.clone() };
                    let n = read.chars().count() + if first_of_doc { header.chars().count() } else { 0 };
                    if used + n > s.reading_budget_chars {
                        break 'docs;
                    }
                    used += n;
                    if first_of_doc {
                        headers.insert(name.doc_id, header.clone());
                    }
                    first_of_doc = false;
                    given.insert(passage);
                    picked.push(Picked { doc_id: name.doc_id, document, passage, position, text });
                }
            }
        }
        next.retain(|d, _| headers.contains_key(d));
        let top = ps.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1));
        let project_facts = match top.filter(|(_, v)| **v >= s.project_facts_min_score).map(|(i, _)| &self.projects[i]) {
            Some(p) => Some(format!("[{}]\n{}", p.name, self.store.facts(p.number)?)),
            None => None,
        };
        if let Some(f) = &project_facts {
            used += f.chars().count();
        }
        tm.pick_ms = ms(t);
        tm.total_ms = ms(t0);
        let top_project = top.map(|(i, v)| (self.projects[i].id, *v));
        let weak_match = pass_lex.iter().all(|&v| v < 21.5) && nearest.best.iter().all(|&(v, _)| v < 0.54);
        let words_only = qv.is_none();
        Ok(SearchResult { weak_match, words_only, ranked, picked, headers, next, chars: used, project_facts, word_list: word, meaning_list: meaning, top_project, timings: tm })
    }

    fn project_of(&self, document: u32) -> Option<&Project> {
        let number = self.first.documents.project[document as usize];
        self.projects.iter().find(|p| p.number == number)
    }

    /// Keeps the first document of each copy group, up to `k`.
    fn fold(&self, documents: impl Iterator<Item = u32>, k: usize) -> Vec<u32> {
        let mut seen = HashSet::new();
        documents.filter(|&d| seen.insert(self.first.documents.copy[d as usize])).take(k).collect()
    }

    /// Word scores of every document and of every passage (0 without a match): BM25 with a weight
    /// per column, as FTS5's `bm25()` gives it, counted as if each place held a passage of its own
    /// (ADR-019). A document's words are its name, folder and first line, and its passages' words.
    fn word_scores(&self, words: &[Word]) -> Result<(Vec<f64>, Vec<f64>)> {
        let s = &self.settings;
        let (texts, copies, p_places, d_words) = (&self.texts, &self.copies, &self.p_places, &self.d_words);
        let (p_words, live) = (&self.first.words, &self.first.documents.live);
        let places: u64 = p_places.iter().map(|&n| n as u64).sum();
        let p_total: u64 = p_places.iter().zip(p_words).map(|(&n, &w)| n as u64 * w as u64).sum();
        let living = || live.iter().zip(d_words).filter(|(live, _)| **live).map(|(_, n)| *n as u64);
        let of_passages = Bm25::new(places, p_total);
        let of_documents = Bm25::new(living().count() as u64, living().sum());
        type Scores = (Vec<(u32, f64)>, Vec<(u32, f64)>);
        let scores: Vec<Scores> = words
            .par_iter()
            .zip(self.store.find(words)?)
            .map(|(word, Found { passages: mut found, documents })| {
                found.retain(|&(p, _)| p_places[p as usize] > 0);
                let weight = if word.bigram { s.weight_bigrams } else { s.weight_body };
                // the weighted count of the word in each text, then in each document
                let mut in_text = vec![0.0; copies.rows()];
                for &(p, n) in &found {
                    for &t in texts.row(p as usize) {
                        in_text[t as usize] += weight * n as f64;
                    }
                }
                let mut in_doc = vec![0.0; live.len()];
                for (t, &n) in in_text.iter().enumerate().filter(|(_, n)| **n > 0.0) {
                    for &d in copies.row(t) {
                        in_doc[d as usize] = n;
                    }
                }
                for (d, column, n) in documents.into_iter().filter(|&(d, ..)| live[d as usize]) {
                    in_doc[d as usize] += [s.weight_file_name, s.weight_folder, s.weight_first_line][column as usize] * n as f64;
                }
                let idf = of_documents.idf(in_doc.iter().filter(|n| **n > 0.0).count() as u64);
                let share = if word.extra { s.retry_word_weight } else { 1.0 };
                let d_scores = in_doc
                    .iter()
                    .enumerate()
                    .filter(|(_, n)| **n > 0.0)
                    .map(|(d, &n)| (d as u32, share * idf * of_documents.count(n, d_words[d])))
                    .collect();
                if word.extra {
                    return (d_scores, Vec::new());
                }
                let weight = if word.bigram { s.weight_bigrams } else { 1.0 };
                let idf = of_passages.idf(found.iter().map(|&(p, _)| p_places[p as usize] as u64).sum());
                let p_scores = found
                    .iter()
                    .map(|&(p, n)| (p, idf * of_passages.count(weight * n as f64, p_words[p as usize] as u32)))
                    .collect();
                (d_scores, p_scores)
            })
            .collect();
        let mut of_doc = vec![0.0; live.len()];
        let mut of_passage = vec![0.0; p_words.len()];
        for (d_scores, p_scores) in scores {
            for (d, v) in d_scores {
                of_doc[d as usize] += v;
            }
            for (p, v) in p_scores {
                of_passage[p as usize] += v;
            }
        }
        Ok((of_doc, of_passage))
    }

    /// The best score among a document's passages, for every document that holds one of them.
    fn best_of_documents(&self, scored: &[(f64, u32)]) -> HashMap<u32, f64> {
        let mut best: HashMap<u32, f64> = HashMap::new();
        for &(v, p) in scored {
            for &d in self.texts.row(p as usize).iter().flat_map(|&t| self.copies.row(t as usize)) {
                let e = best.entry(d).or_insert(v);
                *e = e.max(v);
            }
        }
        best
    }

    /// Each document's passages, best first, by their place in it (ADR-005 step 6, ADR-012). A
    /// passage that a document repeats stands once, at its first place.
    fn passage_orders(&self, documents: &[u32], qv: Option<&[f32]>, lex: &[f64], nearest: &Nearest) -> Result<Vec<Vec<usize>>> {
        let places = |&d: &u32| {
            let (passages, mut seen) = (self.passages(d), HashSet::new());
            let at: Vec<usize> = (0..passages.len()).filter(|&i| seen.insert(passages[i])).collect();
            let own: Vec<u32> = at.iter().map(|&i| passages[i]).collect();
            (at, own)
        };
        let all: Vec<(Vec<usize>, Vec<u32>)> = documents.iter().map(places).collect();
        // one passage alone needs no order
        let asked: Vec<u32> = all.iter().filter(|(at, _)| at.len() > 1).flat_map(|(_, own)| own).copied().collect();
        let mut cos = match (&nearest.known, qv) {
            (None, Some(qv)) => self.store.cosines(qv, &asked)?,
            (known, _) => asked.iter().map(|p| known.as_ref().and_then(|k| k.get(p)).copied().unwrap_or(f64::NEG_INFINITY)).collect(),
        }
        .into_iter();
        let order = |(at, own): (Vec<usize>, Vec<u32>)| {
            if at.len() == 1 {
                return at;
            }
            let cos: Vec<f64> = cos.by_ref().take(own.len()).collect();
            let lex: Vec<f64> = own.iter().map(|&p| lex.get(p as usize).copied().unwrap_or(0.0)).collect();
            let order = order_passages(&lex, &cos, &self.settings.passage_order, self.settings.passage_order_constant);
            order.into_iter().map(|k| at[k]).collect()
        };
        Ok(all.into_iter().map(order).collect())
    }

    /// A document's passages, best first, for a question (diagnostics; same order as step 7).
    pub fn passage_ranking(&self, question: &str, document: u32) -> Result<Vec<u32>> {
        let (u, g) = self.question_terms(question)?;
        let qv = self.language.vector(question)?;
        let words: Vec<Word> = u
            .iter()
            .map(|form| Word { form, bigram: false, extra: false })
            .chain(g.iter().map(|form| Word { form, bigram: true, extra: false }))
            .collect();
        let (_, lex) = self.word_scores(&words)?;
        let orders = self.passage_orders(&[document], qv.as_deref(), &lex, &Nearest::default())?;
        Ok(orders[0].iter().map(|&at| self.passages(document)[at]).collect())
    }

    /// A document's passages as (passage, first character, end character) of its text.
    pub fn passage_spans(&self, document: u32) -> Result<Vec<(u32, usize, usize)>> {
        let (passages, mut at) = (self.passages(document), 0);
        let span = |(&p, text): (&u32, String)| {
            let start = at;
            at += text.chars().count();
            (p, start, at)
        };
        Ok(passages.iter().zip(self.store.texts(passages)?).map(span).collect())
    }

    fn question_terms(&self, question: &str) -> Result<(Vec<String>, Vec<String>)> {
        let mut u: Vec<String> = Vec::new();
        let mut g: Vec<String> = Vec::new();
        for t in self.language.analyzer.terms(question)? {
            if !u.contains(&t.form) {
                u.push(t.form.clone());
            }
            if let Some(x) = t.gram
                && !g.contains(&x)
            {
                g.push(x);
            }
        }
        Ok((u, g))
    }
}

/// The terms of FTS5's `bm25()`: https://www.sqlite.org/fts5.html#the_bm25_function
struct Bm25 {
    rows: f64,
    average: f64,
}

impl Bm25 {
    fn new(rows: u64, words: u64) -> Bm25 {
        Bm25 { rows: rows as f64, average: words as f64 / rows.max(1) as f64 }
    }

    fn idf(&self, found: u64) -> f64 {
        let v = ((self.rows - found as f64 + 0.5) / (found as f64 + 0.5)).ln();
        if v > 0.0 { v } else { 1e-6 }
    }

    fn count(&self, n: f64, words: u32) -> f64 {
        n * 2.2 / (n + 1.2 * (0.25 + 0.75 * words as f64 / self.average))
    }
}

fn ms(t: Instant) -> f64 {
    t.elapsed().as_secs_f64() * 1000.0
}

/// Orders passages, best first (ADR-005 step 6 and ADR-012), given the word score (0 without a
/// match) and cosine (minus infinity when it is not known) of each.
/// "fused": 1/(c + rank by word score), when a word matched, plus 1/(c + rank by cosine), when known;
/// "meaning": cosine first, word score on ties; "words": word score first, cosine on ties.
pub fn order_passages(lex: &[f64], cos: &[f64], mode: &str, c: f64) -> Vec<usize> {
    let mut v: Vec<usize> = (0..lex.len()).collect();
    match mode {
        "meaning" => v.sort_by(|&a, &b| cos[b].total_cmp(&cos[a]).then(lex[b].total_cmp(&lex[a]))),
        "words" => v.sort_by(|&a, &b| lex[b].total_cmp(&lex[a]).then(cos[b].total_cmp(&cos[a]))),
        _ => {
            let mut score = vec![0.0; lex.len()];
            for (list, none) in [(lex, 0.0), (cos, f64::NEG_INFINITY)] {
                v.sort_by(|&a, &b| list[b].total_cmp(&list[a]).then(a.cmp(&b)));
                for (rank, &i) in v.iter().enumerate().filter(|&(_, &i)| list[i] > none) {
                    score[i] += 1.0 / (c + rank as f64);
                }
            }
            v.sort_by(|&a, &b| score[b].total_cmp(&score[a]).then(a.cmp(&b)));
        }
    }
    v
}

/// The passages handed over for one document of `n` passages: its best `take`, each with
/// `neighbours` passages before and after it, in text order.
pub fn choose(order: &[usize], take: usize, neighbours: usize, n: usize) -> Vec<usize> {
    let mut out: Vec<usize> =
        order.iter().take(take).flat_map(|&p| p.saturating_sub(neighbours)..(p + neighbours + 1).min(n)).collect();
    out.sort_unstable();
    out.dedup();
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::each_word;
    use common::layout::each_length;
    use rusqlite::Connection;

    #[test]
    fn orders_by_meaning_or_words_or_both() {
        let (lex, cos) = ([5.0, 0.0, 1.0], [0.2, 0.9, 0.5]);
        assert_eq!(order_passages(&lex, &cos, "meaning", 10.0), [1, 2, 0]);
        assert_eq!(order_passages(&lex, &cos, "words", 10.0), [0, 2, 1]);
        // fused: 0 = 1/10 + 1/12, 1 = 1/10, 2 = 1/11 + 1/11
        assert_eq!(order_passages(&lex, &cos, "fused", 10.0), [0, 2, 1]);
        // 1 = 1/10, 0 = 1/10, 2 = 1/11: a cosine that is not known gives nothing
        assert_eq!(order_passages(&lex, &[f64::NEG_INFINITY, 0.9, f64::NEG_INFINITY], "fused", 10.0), [0, 1, 2]);
    }

    #[test]
    fn choose_adds_neighbours_inside_the_document() {
        assert_eq!(choose(&[4, 8, 6], 1, 0, 9), [4]);
        assert_eq!(choose(&[4, 8, 6], 2, 1, 9), [3, 4, 5, 7, 8]);
        assert_eq!(choose(&[0], 1, 2, 2), [0, 1]);
    }

    #[test]
    fn word_scores_are_those_of_fts5() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(common::layout::DATABASE_SQL).unwrap();
        db.execute_batch("CREATE VIRTUAL TABLE temp.passage_words USING fts5vocab(main, passage_index, instance)").unwrap();
        let long = "etc ".repeat(200);
        let rows = [("door stair door", "do st"), ("stair", "st st"), ("c++ hall", "ha"), (&long, "etc"), ("roof", ""), ("wall", "")];
        for (body, bigrams) in rows {
            db.execute("INSERT INTO passage_index (body, body_bigrams) VALUES (?, ?)", [body, bigrams]).unwrap();
        }
        let mut length = vec![0; rows.len()];
        each_length(&db, "passage_index", |id, n| length[id as usize - 1] = n).unwrap();
        assert_eq!(length, [5, 3, 3, 201, 1, 1]);
        let bm25 = Bm25::new(rows.len() as u64, length.iter().map(|&n| n as u64).sum());
        for (word, column, weight) in [("door", "body", 1.0), ("stair", "body", 1.0), ("c++", "body", 1.0), ("st", "body_bigrams", 0.5)] {
            let mut count = vec![0.0; rows.len()];
            each_word(&db, "passage_words", word, |id, c| count[id as usize - 1] += if c == column { weight } else { 0.0 }).unwrap();
            let idf = bm25.idf(count.iter().filter(|n| **n > 0.0).count() as u64);
            let mut st = db
                .prepare("SELECT rowid, -bm25(passage_index, 1.0, 0.5) FROM passage_index WHERE passage_index MATCH ? ORDER BY rowid")
                .unwrap();
            let expected: Vec<(i64, f64)> = st
                .query_map([format!("{{{column}}} : \"{word}\"")], |r| Ok((r.get(0)?, r.get(1)?)))
                .unwrap()
                .collect::<rusqlite::Result<_>>()
                .unwrap();
            assert_eq!(expected.len(), count.iter().filter(|n| **n > 0.0).count());
            for (id, score) in expected {
                let own = idf * bm25.count(count[id as usize - 1], length[id as usize - 1]);
                assert!((own - score).abs() < 1e-9, "{word} in {id}: {own} against {score}");
            }
        }
    }
}
