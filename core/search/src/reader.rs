//! Steps 1 to 7 of SPEC "Answering a question" (formulas: ADR-005; values: `settings.json`).

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::LazyLock;
use std::time::Instant;

use anyhow::{Context, Result, bail, ensure};
use common::analyzer::Analyzer;
use common::model::{DIMS, Device, Model};
use rayon::prelude::*;
use regex::Regex;
use serde::Serialize;

use crate::question::{nospace, years};
use crate::settings::Settings;
use crate::store::{Doc, Found, Lists, Store, Word, keep_first};

static NAME_SEP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\-_/\.]+").unwrap());

struct Project {
    id: i64,
    name: String,
    facts: String,
    terms: HashSet<String>,
    strings: Vec<String>,
}

/// What the reader opens once at start.
pub struct Reader {
    pub store: Box<dyn Store>,
    analyzer: Analyzer,
    model: Model,
    /// The passages of a text in order, the texts of a passage, the documents of a text. Passages
    /// are numbered from 0 here (passage_id - 1), texts and documents by their place in memory.
    passages: Lists,
    texts: Lists,
    copies: Lists,
    /// Words of a passage, and how many documents' places hold it (0 for a gap in the ids).
    p_words: Vec<u32>,
    p_places: Vec<u32>,
    /// Words of a document: its name, folder and first line, and those of its passages.
    d_words: Vec<u32>,
    /// By document id.
    docs: Vec<Doc>,
    doc_ix: HashMap<i64, usize>,
    projects: Vec<Project>,
    /// By project id: its place in `projects`.
    project_ix: HashMap<i64, usize>,
    name_idf: HashMap<String, f64>,
    pub settings: Settings,
    pub read_up_to: String,
}

/// A passage handed to the AI.
#[derive(Debug, Clone, Serialize)]
pub struct Picked {
    pub doc_id: i64,
    pub passage_id: i64,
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
    /// Documents in the fused order, copies shown once.
    pub ranked: Vec<i64>,
    /// Passages handed to the AI, in reading order.
    pub picked: Vec<Picked>,
    /// Characters the AI reads: passages with their header lines, and project facts.
    pub chars: usize,
    /// The project the question names, with its facts, when step 2 finds one.
    pub project_facts: Option<String>,
    /// The word list and the meaning list before fusion (documents, copies shown once), and the
    /// project step's best project with its score: kept for diagnosis.
    pub word_list: Vec<i64>,
    pub meaning_list: Vec<i64>,
    pub top_project: Option<(i64, f64)>,
    /// For each document read, its next best passages not handed over (for the AI's one request for more).
    pub next: HashMap<i64, Vec<i64>>,
    pub timings: Timings,
}

impl Reader {
    pub fn open(mut store: Box<dyn Store>, kiwi_dir: &Path, model_file: &Path, tokenizer_file: &Path, settings: Settings) -> Result<Reader> {
        let db = store.catalogue();
        let meta: HashMap<String, String> = db
            .prepare("SELECT key, value FROM meta")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let analyzer = Analyzer::load(kiwi_dir)?;
        if meta.get("analyzer_version").map(String::as_str) != Some(analyzer.version()) {
            bail!("database was built with Kiwi {:?}, this reader has {}", meta.get("analyzer_version"), analyzer.version());
        }
        let model = Model::load(model_file, tokenizer_file, 4, Device::Cpu)?;

        // projects, their names for step 2, and their facts for step 7
        let mut projects = Vec::new();
        let mut project_ix = HashMap::new();
        {
            let mut st = db.prepare("SELECT project_id, name FROM project ORDER BY project_id")?;
            let rows: Vec<(i64, String)> = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
            for (id, name) in rows {
                let mut names = vec![name.clone()];
                let mut a = db.prepare_cached("SELECT alias_written FROM project_alias WHERE project_id = ?1 AND source = 'names_v1'")?;
                names.extend(a.query_map([id], |r| r.get::<_, String>(0))?.filter_map(|x| x.ok()));
                let joined = names.join(" / ");
                let terms = analyzer.terms(&NAME_SEP.replace_all(&joined, " "))?.into_iter().map(|t| t.form).collect();
                let strings = names.iter().map(|n| nospace(n)).filter(|s| s.chars().count() >= 3).collect();
                let mut c = db.prepare_cached("SELECT field, text FROM card WHERE project_id = ?1 ORDER BY card_id")?;
                let facts: Vec<String> = c.query_map([id], |r| Ok(format!("{}: {}", r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.filter_map(|x| x.ok()).collect();
                project_ix.insert(id, projects.len());
                projects.push(Project { id, name, facts: facts.join("\n"), terms, strings });
            }
        }
        let n = projects.len() as f64;
        let mut df: HashMap<String, f64> = HashMap::new();
        for p in &projects {
            for t in &p.terms {
                *df.entry(t.clone()).or_default() += 1.0;
            }
        }
        let name_idf = df.into_iter().map(|(t, d)| (t, (1.0 + (n - d + 0.5) / (d + 0.5)).ln())).collect();

        let outline = store.outline()?;
        let (docs, passages, p_words) = (outline.docs, outline.passages, outline.passage_words);
        let doc_ix = docs.iter().enumerate().map(|(i, d)| (d.doc_id, i)).collect();
        let texts = passages.turned(p_words.len());
        let copies = Lists::new(passages.rows(), docs.iter().enumerate().map(|(i, d)| (d.text as u32, i as u32)));

        // how long each document is, in words, for the word scores
        let mut p_places = vec![0u32; p_words.len()];
        let mut t_words = vec![0u32; passages.rows()];
        for (t, words) in t_words.iter_mut().enumerate() {
            for &p in passages.row(t) {
                *words += p_words[p as usize];
                p_places[p as usize] += copies.row(t).len() as u32;
            }
        }
        let d_words = docs.iter().zip(outline.document_words).map(|(d, own)| t_words[d.text] + own).collect();
        Ok(Reader {
            store,
            analyzer,
            model,
            passages,
            texts,
            copies,
            p_words,
            p_places,
            d_words,
            docs,
            doc_ix,
            projects,
            project_ix,
            name_idf,
            settings,
            read_up_to: meta.get("read_up_to").cloned().unwrap_or_default(),
        })
    }

    /// The header line in front of a document's passages.
    pub fn header(&self, doc_id: i64) -> Result<String> {
        let (name, date): (String, Option<String>) = self
            .store
            .catalogue()
            .prepare_cached("SELECT f.name, d.date FROM document d JOIN file f USING (file_id) WHERE d.doc_id = ?1")?
            .query_row([doc_id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let p = self.project(&self.docs[self.doc_ix[&doc_id]]).map_or("-", |p| p.name.as_str());
        Ok(format!("[{p}] {name} {}\n", date.as_deref().unwrap_or("-")))
    }

    fn project(&self, d: &Doc) -> Option<&Project> {
        Some(&self.projects[*self.project_ix.get(&d.project_id?)?])
    }

    pub fn project_id_of(&self, doc_id: i64) -> Option<i64> {
        self.doc_ix.get(&doc_id).and_then(|&i| self.project(&self.docs[i])).map(|p| p.id)
    }

    pub fn copy_group(&self, doc_id: i64) -> Option<i64> {
        self.doc_ix.get(&doc_id).map(|&i| self.docs[i].copy_group)
    }

    pub fn search(&mut self, question: &str, this_year: i32) -> Result<SearchResult> {
        self.search_wider(question, &[], this_year)
    }

    /// The search with other words for the question added to the word list at a lower weight
    /// (the retry of SPEC "Settings of the search").
    pub fn search_wider(&mut self, question: &str, other_words: &[String], this_year: i32) -> Result<SearchResult> {
        let s = self.settings.clone();
        let t0 = Instant::now();
        let mut tm = Timings::default();

        // 1. read the question
        let (u, g) = self.question_terms(question)?;
        let mut extra: Vec<String> = Vec::new();
        for w in other_words {
            for t in self.analyzer.terms(w)? {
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
        let pscore = |d: &Doc| d.project_id.and_then(|p| self.project_ix.get(&p)).map_or(0.0, |&i| ps[i]);
        let ymatch = |d: &Doc| !ys.is_empty() && ys.contains(&d.year);
        tm.project_ms = ms(t);

        // 3. word list
        let t = Instant::now();
        let mut word: Vec<usize> = Vec::new();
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
            let mut top: Vec<u32> = (0..pass_lex.len() as u32).filter(|&p| pass_lex[p as usize] > 0.0).collect();
            let by_score = |a: &u32, b: &u32| pass_lex[*b as usize].total_cmp(&pass_lex[*a as usize]).then(a.cmp(b));
            keep_first(&mut top, s.passage_candidates_words, by_score);
            for (i, v) in self.best_of_documents(top.iter().map(|&p| (p, pass_lex[p as usize]))) {
                sd[i] += s.weight_best_passage * v;
            }
            let mut scored: Vec<(usize, f64)> = sd
                .into_iter()
                .enumerate()
                .filter(|&(_, v)| v > 0.0)
                .map(|(i, v)| {
                    let d = &self.docs[i];
                    let mut x = v + s.project_lift_words * pscore(d);
                    if ymatch(d) {
                        x += s.year_bonus_words;
                    }
                    (i, x)
                })
                .collect();
            scored.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
            word = self.fold(scored.into_iter().map(|x| x.0), s.word_list_documents);
        }
        tm.words_ms = ms(t);

        // 4. meaning list
        let t = Instant::now();
        let qv = question_vector(&mut self.model, question)?;
        tm.embed_ms = ms(t);
        let t = Instant::now();
        let cos = self.store.nearest(&qv, &self.p_places, &s)?;
        let mut v: Vec<(f64, usize)> = self
            .best_of_documents(cos.iter().map(|&(c, p)| (p, c)))
            .into_iter()
            .map(|(i, c)| {
                let d = &self.docs[i];
                let mut x = c + s.project_lift_meaning * pscore(d).min(30.0) / 30.0;
                if ymatch(d) {
                    x += s.year_bonus_meaning_share * s.project_lift_meaning;
                }
                (x, i)
            })
            .collect();
        v.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        let meaning = self.fold(v.into_iter().map(|x| x.1), s.meaning_list_documents);
        tm.meaning_ms = ms(t);

        // 5. fuse
        let mut f: HashMap<usize, f64> = HashMap::new();
        for list in [&word, &meaning] {
            for (r, &d) in list.iter().enumerate() {
                *f.entry(d).or_default() += 1.0 / (s.fusion_constant + r as f64 + 1.0);
            }
        }
        let mut fused: Vec<(usize, f64)> = f.into_iter().collect();
        fused.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        let ranked = self.fold(fused.into_iter().map(|x| x.0), usize::MAX);

        // 7. pick passages until the reading budget is full
        let t = Instant::now();
        let mut picked = Vec::new();
        let mut next: HashMap<i64, Vec<i64>> = HashMap::new();
        let mut used = 0usize;
        // a passage that several documents share is read once; the others only name that source
        let mut given: HashSet<i64> = HashSet::new();
        'docs: for (rank, &di) in ranked.iter().enumerate() {
            let d = &self.docs[di];
            let header = self.header(d.doc_id)?.chars().count();
            let take = if rank < s.first_documents { s.first_documents_passages } else { s.passages_per_document };
            let ids = self.passages.row(d.text);
            let order = self.passage_order(di, &qv, &pass_lex)?;
            let mut first_of_doc = true;
            let chosen = choose(&order, take, s.neighbours, ids.len());
            let id = |at: usize| ids[at] as i64 + 1;
            next.insert(d.doc_id, order.iter().filter(|p| !chosen.contains(p)).take(s.more_passages_per_document).map(|&p| id(p)).collect());
            for position in chosen {
                let passage_id = id(position);
                let text = self.store.passage_text(passage_id)?.trim().to_string();
                // the header line is counted once per document
                let read = if given.contains(&passage_id) { same_passage("S00") } else { text.clone() };
                let n = read.chars().count() + if first_of_doc { header } else { 0 };
                if used + n > s.reading_budget_chars {
                    break 'docs;
                }
                used += n;
                first_of_doc = false;
                given.insert(passage_id);
                picked.push(Picked { doc_id: d.doc_id, passage_id, position, text });
            }
        }
        let top = ps.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1));
        let project_facts = top.filter(|(_, v)| **v >= s.project_facts_min_score).map(|(i, _)| {
            let p = &self.projects[i];
            format!("[{}]\n{}", p.name, p.facts)
        });
        if let Some(f) = &project_facts {
            used += f.chars().count();
        }
        next.retain(|d, _| picked.iter().any(|p| p.doc_id == *d));
        tm.pick_ms = ms(t);
        tm.total_ms = ms(t0);
        let ids = |v: &[usize]| v.iter().map(|&i| self.docs[i].doc_id).collect::<Vec<_>>();
        let top_project = top.map(|(i, v)| (self.projects[i].id, *v));
        let weak_match = pass_lex.iter().all(|&v| v < 21.5) && cos.iter().all(|&(v, _)| v < 0.54);
        Ok(SearchResult { weak_match, ranked: ids(&ranked), picked, next, chars: used, project_facts, word_list: ids(&word), meaning_list: ids(&meaning), top_project, timings: tm })
    }

    /// Keeps the first document of each copy group, up to `k`.
    fn fold(&self, it: impl Iterator<Item = usize>, k: usize) -> Vec<usize> {
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for i in it {
            if out.len() >= k {
                break;
            }
            if seen.insert(self.docs[i].copy_group) {
                out.push(i);
            }
        }
        out
    }

    /// Word scores of every document and of every passage (0 without a match): BM25 with a weight
    /// per column, as FTS5's `bm25()` gives it, counted as if each place held a passage of its own
    /// (ADR-019). A document's words are its name, folder and first line, and its passages' words.
    fn word_scores(&self, words: &[Word]) -> Result<(Vec<f64>, Vec<f64>)> {
        let s = &self.settings;
        let places: u64 = self.p_places.iter().map(|&n| n as u64).sum();
        let p_total: u64 = self.p_places.iter().zip(&self.p_words).map(|(&n, &w)| n as u64 * w as u64).sum();
        let d_total: u64 = self.d_words.iter().map(|&n| n as u64).sum();
        let of_passages = Bm25::new(places, p_total);
        let of_documents = Bm25::new(self.docs.len() as u64, d_total);
        type Scores = (Vec<(u32, f64)>, Vec<(u32, f64)>);
        let (texts, copies) = (&self.texts, &self.copies);
        let (docs, p_words, p_places, d_words) = (&self.docs, &self.p_words, &self.p_places, &self.d_words);
        let scores: Vec<Scores> = words
            .par_iter()
            .zip(self.store.find(words)?)
            .map(|(word, Found { passages: found, documents })| {
                let weight = if word.bigram { s.weight_bigrams } else { s.weight_body };
                // the weighted count of the word in each text, then in each document
                let mut in_text = vec![0.0; copies.rows()];
                for &(p, n) in &found {
                    for &t in texts.row(p as usize) {
                        in_text[t as usize] += weight * n as f64;
                    }
                }
                let mut in_doc = vec![0.0; docs.len()];
                for (t, &n) in in_text.iter().enumerate().filter(|(_, n)| **n > 0.0) {
                    for &d in copies.row(t) {
                        in_doc[d as usize] = n;
                    }
                }
                let mut d = 0;
                for (id, [name, folder, first_line]) in documents {
                    while docs.get(d).is_some_and(|x| x.doc_id < id) {
                        d += 1;
                    }
                    if docs.get(d).is_some_and(|x| x.doc_id == id) {
                        in_doc[d] += s.weight_file_name * name as f64
                            + s.weight_folder * folder as f64
                            + s.weight_first_line * first_line as f64;
                    }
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
                    .map(|&(p, n)| (p, idf * of_passages.count(weight * n as f64, p_words[p as usize])))
                    .collect();
                (d_scores, p_scores)
            })
            .collect();
        let mut of_doc = vec![0.0; self.docs.len()];
        let mut of_passage = vec![0.0; self.p_words.len()];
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
    fn best_of_documents(&self, scored: impl Iterator<Item = (u32, f64)>) -> HashMap<usize, f64> {
        let mut best: HashMap<usize, f64> = HashMap::new();
        for (p, v) in scored {
            for &d in self.texts.row(p as usize).iter().flat_map(|&t| self.copies.row(t as usize)) {
                let e = best.entry(d as usize).or_insert(v);
                *e = e.max(v);
            }
        }
        best
    }

    /// A document's passages, best first, by their place in it (ADR-005 step 6, ADR-012). A passage
    /// the document repeats stands once, at its first place.
    fn passage_order(&self, di: usize, qv: &[f32], lex: &[f64]) -> Result<Vec<usize>> {
        let ids = self.passages.row(self.docs[di].text);
        let mut seen = HashSet::new();
        let at: Vec<usize> = (0..ids.len()).filter(|&i| seen.insert(ids[i])).collect();
        if at.len() == 1 {
            return Ok(at);
        }
        let own: Vec<u32> = at.iter().map(|&i| ids[i]).collect();
        let cos = self.store.cosines(qv, &own)?;
        let lex: Vec<f64> = own.iter().map(|&p| lex.get(p as usize).copied().unwrap_or(0.0)).collect();
        let order = order_passages(&lex, &cos, &self.settings.passage_order, self.settings.passage_order_constant);
        Ok(order.into_iter().map(|k| at[k]).collect())
    }

    /// A document's passages, best first, for a question (diagnostics; same order as step 7).
    pub fn passage_ranking(&mut self, question: &str, doc_id: i64) -> Result<Vec<i64>> {
        let (u, g) = self.question_terms(question)?;
        let qv = question_vector(&mut self.model, question)?;
        let di = *self.doc_ix.get(&doc_id).context("unknown document")?;
        let words: Vec<Word> = u
            .iter()
            .map(|form| Word { form, bigram: false, extra: false })
            .chain(g.iter().map(|form| Word { form, bigram: true, extra: false }))
            .collect();
        let (_, lex) = self.word_scores(&words)?;
        let ids = self.passages.row(self.docs[di].text);
        Ok(self.passage_order(di, &qv, &lex)?.into_iter().map(|at| ids[at] as i64 + 1).collect())
    }

    /// A document's passages as (passage_id, first character, end character) of its text.
    pub fn passage_spans(&self, doc_id: i64) -> Result<Vec<(i64, usize, usize)>> {
        let di = *self.doc_ix.get(&doc_id).context("unknown document")?;
        let mut at = 0;
        self.passages
            .row(self.docs[di].text)
            .iter()
            .map(|&p| {
                let id = p as i64 + 1;
                let start = at;
                at += self.store.passage_text(id)?.chars().count();
                Ok((id, start, at))
            })
            .collect()
    }

    fn question_terms(&self, question: &str) -> Result<(Vec<String>, Vec<String>)> {
        let mut u: Vec<String> = Vec::new();
        let mut g: Vec<String> = Vec::new();
        for t in self.analyzer.terms(question)? {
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

    pub fn project_name_of(&self, doc_id: i64) -> Result<String> {
        let d = &self.docs[*self.doc_ix.get(&doc_id).context("unknown document")?];
        Ok(self.project(d).map(|p| p.name.clone()).unwrap_or_default())
    }
}

fn question_vector(model: &mut Model, question: &str) -> Result<Vec<f32>> {
    let v = model.embed(&[question])?.concat();
    ensure!(v.len() == DIMS, "wrong embedding dimensions");
    Ok(v)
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
/// match) and cosine of each.
/// "fused": 1/(c + rank by word score), when a word matched, plus 1/(c + rank by cosine);
/// "meaning": cosine first, word score on ties; "words": word score first, cosine on ties.
pub fn order_passages(lex: &[f64], cos: &[f64], mode: &str, c: f64) -> Vec<usize> {
    let mut v: Vec<usize> = (0..lex.len()).collect();
    match mode {
        "meaning" => v.sort_by(|&a, &b| cos[b].total_cmp(&cos[a]).then(lex[b].total_cmp(&lex[a]))),
        "words" => v.sort_by(|&a, &b| lex[b].total_cmp(&lex[a]).then(cos[b].total_cmp(&cos[a]))),
        _ => {
            let mut score = vec![0.0; lex.len()];
            for (list, only_found) in [(lex, true), (cos, false)] {
                v.sort_by(|&a, &b| list[b].total_cmp(&list[a]).then(a.cmp(&b)));
                for (rank, &i) in v.iter().enumerate().filter(|&(_, &i)| !only_found || list[i] > 0.0) {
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
