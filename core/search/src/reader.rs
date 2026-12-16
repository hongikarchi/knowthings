//! Steps 1 to 7 of SPEC "Answering a question" (formulas: ADR-005; values: `settings.json`).

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::LazyLock;
use std::time::Instant;

use anyhow::{Context, Result, bail};
use common::analyzer::Analyzer;
use common::layout::{LAYOUT_VERSION, fts_or};
use crate::embedding::QuestionModel;
use common::vectors::{BITS_BYTES, bits_agreement, cosine_bytes, to_bits};
use regex::Regex;
use rusqlite::{Connection, OpenFlags, params};
use serde::Serialize;

use crate::question::{nospace, years};
use crate::settings::Settings;

static NAME_SEP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\-_/\.]+").unwrap());

struct Doc {
    doc_id: i64,
    project: usize,
    year: i32,
    copy_group: i64,
    version_group: Option<i64>,
    name: String,
    date: String,
    first_p: i64,
    last_p: i64,
}

struct Project {
    id: i64,
    name: String,
    facts: String,
    terms: HashSet<String>,
    strings: Vec<String>,
}

/// What the reader opens once at start.
pub struct Reader {
    db: Connection,
    analyzer: Analyzer,
    model: QuestionModel,
    bits: Vec<u8>,
    p_doc: Vec<u32>,
    docs: Vec<Doc>,
    doc_ix: HashMap<i64, usize>,
    projects: Vec<Project>,
    name_idf: HashMap<String, f64>,
    pub settings: Settings,
    pub read_up_to: String,
}

/// A passage handed to the AI.
#[derive(Debug, Clone, Serialize)]
pub struct Picked {
    pub doc_id: i64,
    pub passage_id: i64,
    pub text: String,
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
    pub fn open(db_file: &Path, kiwi_dir: &Path, model_file: &Path, tokenizer_file: &Path, settings: Settings) -> Result<Reader> {
        let db = Connection::open_with_flags(db_file, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let meta: HashMap<String, String> = db
            .prepare("SELECT key, value FROM meta")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        if meta.get("layout_version").map(String::as_str) != Some(LAYOUT_VERSION) {
            bail!("database layout {:?} is not {LAYOUT_VERSION}", meta.get("layout_version"));
        }
        let analyzer = Analyzer::load(kiwi_dir)?;
        if meta.get("analyzer_version").map(String::as_str) != Some(analyzer.version()) {
            bail!("database was built with Kiwi {:?}, this reader has {}", meta.get("analyzer_version"), analyzer.version());
        }
        let model = QuestionModel::load(model_file, tokenizer_file)?;

        // projects, their names for step 2, and their facts for step 7
        let mut projects = Vec::new();
        let mut proj_ix = HashMap::new();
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
                proj_ix.insert(id, projects.len());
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

        // documents and the passage ranges they own
        let mut docs = Vec::new();
        let mut doc_ix = HashMap::new();
        {
            let mut st = db.prepare(
                "SELECT d.doc_id, d.project_id, d.date, d.copy_group, f.name, min(p.passage_id), max(p.passage_id), d.version_group
                 FROM document d JOIN file f ON f.file_id = d.file_id JOIN passage p ON p.doc_id = d.doc_id
                 GROUP BY d.doc_id",
            )?;
            let mut rows = st.query([])?;
            while let Some(r) = rows.next()? {
                let date: Option<String> = r.get(2)?;
                let pid: Option<i64> = r.get(1)?;
                doc_ix.insert(r.get::<_, i64>(0)?, docs.len());
                docs.push(Doc {
                    doc_id: r.get(0)?,
                    project: pid.and_then(|p| proj_ix.get(&p).copied()).unwrap_or(usize::MAX),
                    year: date.as_deref().and_then(|d| d.get(..4)).and_then(|y| y.parse().ok()).unwrap_or(0),
                    copy_group: r.get(3)?,
                    version_group: r.get(7)?,
                    name: r.get(4)?,
                    date: date.unwrap_or_else(|| "-".into()),
                    first_p: r.get(5)?,
                    last_p: r.get(6)?,
                });
            }
        }
        let max_p: i64 = db.query_row("SELECT max(passage_id) FROM passage", [], |r| r.get(0))?;
        let mut p_doc = vec![u32::MAX; max_p as usize];
        for (i, d) in docs.iter().enumerate() {
            for p in d.first_p..=d.last_p {
                p_doc[(p - 1) as usize] = i as u32;
            }
        }
        let mut bits = vec![0u8; max_p as usize * BITS_BYTES];
        {
            let mut st = db.prepare("SELECT first_passage_id, bits FROM passage_bits")?;
            let mut rows = st.query([])?;
            while let Some(r) = rows.next()? {
                let first: i64 = r.get(0)?;
                let b: Vec<u8> = r.get(1)?;
                let at = (first - 1) as usize * BITS_BYTES;
                let end = (at + b.len()).min(bits.len());
                bits[at..end].copy_from_slice(&b[..end - at]);
            }
        }
        Ok(Reader {
            db,
            analyzer,
            model,
            bits,
            p_doc,
            docs,
            doc_ix,
            projects,
            name_idf,
            settings,
            read_up_to: meta.get("read_up_to").cloned().unwrap_or_default(),
        })
    }

    /// The header line in front of a document's passages.
    pub fn header(&self, doc_id: i64) -> String {
        let d = &self.docs[self.doc_ix[&doc_id]];
        let p = self.projects.get(d.project).map(|p| p.name.as_str()).unwrap_or("-");
        format!("[{p}] {} {}\n", d.name, d.date)
    }

    pub fn project_id_of(&self, doc_id: i64) -> Option<i64> {
        self.doc_ix.get(&doc_id).and_then(|&i| self.projects.get(self.docs[i].project)).map(|p| p.id)
    }

    pub fn version_group(&self, doc_id: i64) -> Option<i64> {
        self.doc_ix.get(&doc_id).and_then(|&i| self.docs[i].version_group)
    }

    pub fn copy_group(&self, doc_id: i64) -> Option<i64> {
        self.doc_ix.get(&doc_id).map(|&i| self.docs[i].copy_group)
    }

    pub fn passage_text(&self, passage_id: i64) -> Result<String> {
        Ok(self.db.prepare_cached("SELECT text FROM passage_text WHERE passage_id = ?1")?.query_row([passage_id], |r| r.get(0))?)
    }

    /// The whole text of a document: its passages in order.
    pub fn document_text(&self, doc_id: i64) -> Result<String> {
        let mut st = self.db.prepare_cached("SELECT t.text FROM passage p JOIN passage_text t ON t.passage_id = p.passage_id WHERE p.doc_id = ?1 ORDER BY p.start_byte")?;
        let parts: Vec<String> = st.query_map([doc_id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(parts.concat())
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
        let pscore = |d: &Doc| ps.get(d.project).copied().unwrap_or(0.0);
        let ymatch = |d: &Doc| !ys.is_empty() && ys.contains(&d.year);
        tm.project_ms = ms(t);

        // 3. word list
        let t = Instant::now();
        let mut word: Vec<usize> = Vec::new();
        let mut pass_lex: HashMap<i64, f64> = HashMap::new();
        if !u.is_empty() || !g.is_empty() {
            let mut q = Vec::new();
            if !u.is_empty() {
                q.push(format!("{{file_name folder_path first_line body}} : ({})", fts_or(&u)));
            }
            if !g.is_empty() {
                q.push(format!("{{body_bigrams}} : ({})", fts_or(&g)));
            }
            let dq = q.join(" OR ");
            let mut sd: HashMap<usize, f64> = HashMap::new();
            {
                let mut st = self.db.prepare_cached("SELECT rowid, -bm25(document_index, ?2, ?3, ?4, ?5, ?6) FROM document_index WHERE document_index MATCH ?1")?;
                let mut rows = st.query(params![dq, s.weight_file_name, s.weight_folder, s.weight_first_line, s.weight_body, s.weight_bigrams])?;
                while let Some(r) = rows.next()? {
                    if let Some(&i) = self.doc_ix.get(&r.get::<_, i64>(0)?) {
                        sd.insert(i, r.get(1)?);
                    }
                }
                drop(rows);
                if !extra.is_empty() {
                    let eq = format!("{{file_name folder_path first_line body}} : ({})", fts_or(&extra));
                    let mut rows = st.query(params![eq, s.weight_file_name, s.weight_folder, s.weight_first_line, s.weight_body, s.weight_bigrams])?;
                    while let Some(r) = rows.next()? {
                        if let Some(&i) = self.doc_ix.get(&r.get::<_, i64>(0)?) {
                            *sd.entry(i).or_default() += s.retry_word_weight * r.get::<_, f64>(1)?;
                        }
                    }
                }
            }
            let pq = passage_query(&u, &g);
            let mut best: HashMap<usize, f64> = HashMap::new();
            {
                let mut st = self.db.prepare_cached("SELECT rowid, -bm25(passage_index, 1.0, ?2) AS s FROM passage_index WHERE passage_index MATCH ?1 ORDER BY s DESC LIMIT ?3")?;
                let mut rows = st.query(params![pq, s.weight_bigrams, s.passage_candidates_words as i64])?;
                while let Some(r) = rows.next()? {
                    let (pid, v): (i64, f64) = (r.get(0)?, r.get(1)?);
                    pass_lex.insert(pid, v);
                    let di = self.p_doc[(pid - 1) as usize] as usize;
                    let e = best.entry(di).or_insert(0.0);
                    *e = e.max(v);
                }
            }
            for (&i, &v) in &best {
                *sd.entry(i).or_insert(0.0) += s.weight_best_passage * v;
            }
            let mut scored: Vec<(usize, f64)> = sd
                .into_iter()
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
        let qv = self.model.embed(question)?;
        tm.embed_ms = ms(t);
        let t = Instant::now();
        let qb = to_bits(&qv);
        let n = self.p_doc.len();
        let mut agree: Vec<(u32, u32)> = (0..n)
            .filter(|&i| self.p_doc[i] != u32::MAX)
            .map(|i| (bits_agreement(&qb, &self.bits[i * BITS_BYTES..(i + 1) * BITS_BYTES]), i as u32))
            .collect();
        let k = s.bits_candidates.min(agree.len());
        if k > 0 && k < agree.len() {
            agree.select_nth_unstable_by(k - 1, |a, b| b.0.cmp(&a.0));
            agree.truncate(k);
        }
        let mut cos: Vec<(f64, usize)> = Vec::with_capacity(agree.len());
        {
            let mut st = self.db.prepare_cached("SELECT vector FROM passage_vector WHERE passage_id = ?1")?;
            for &(_, i) in &agree {
                let v: Vec<u8> = st.query_row([i as i64 + 1], |r| r.get(0))?;
                cos.push((cosine_bytes(&qv, &v) as f64, i as usize));
            }
        }
        cos.sort_by(|a, b| b.0.total_cmp(&a.0));
        cos.truncate(s.meaning_passages);
        let mut v: Vec<(f64, usize)> = cos
            .iter()
            .map(|&(c, i)| {
                let d = &self.docs[self.p_doc[i] as usize];
                let mut x = c + s.project_lift_meaning * pscore(d).min(30.0) / 30.0;
                if ymatch(d) {
                    x += s.year_bonus_meaning_share * s.project_lift_meaning;
                }
                (x, self.p_doc[i] as usize)
            })
            .collect();
        v.sort_by(|a, b| b.0.total_cmp(&a.0));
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
        let pq = passage_query(&u, &g);
        let mut picked = Vec::new();
        let mut next: HashMap<i64, Vec<i64>> = HashMap::new();
        let mut used = 0usize;
        'docs: for (rank, &di) in ranked.iter().enumerate() {
            let d = &self.docs[di];
            let header = self.header(d.doc_id).chars().count();
            let take = if rank < s.first_documents { s.first_documents_passages } else { s.passages_per_document };
            let order = self.passage_order(di, &qv, &pq, &pass_lex)?;
            let mut first_of_doc = true;
            let chosen = choose(&order, take, s.neighbours, d.first_p, d.last_p);
            next.insert(d.doc_id, order.iter().filter(|p| !chosen.contains(p)).take(s.more_passages_per_document).copied().collect());
            for pid in chosen {
                let text: String = self.db.prepare_cached("SELECT text FROM passage_text WHERE passage_id = ?1")?.query_row([pid], |r| r.get(0))?;
                let text = text.trim().to_string();
                // the header line is counted once per document
                let n = text.chars().count() + if first_of_doc { header } else { 0 };
                if used + n > s.reading_budget_chars {
                    break 'docs;
                }
                used += n;
                first_of_doc = false;
                picked.push(Picked { doc_id: d.doc_id, passage_id: pid, text });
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
        let weak_match = pass_lex.values().all(|&v| v < 21.5) && cos.iter().all(|&(v, _)| v < 0.54);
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

    /// A document's passages, best first: 1/(c + rank by word score), when a word matched, plus
    /// 1/(c + rank by cosine) (ADR-005 step 6).
    fn passage_order(&self, di: usize, qv: &[f32], pq: &str, known: &HashMap<i64, f64>) -> Result<Vec<i64>> {
        let d = &self.docs[di];
        let ids: Vec<i64> = (d.first_p..=d.last_p).collect();
        if ids.len() == 1 {
            return Ok(ids);
        }
        let mut lex: HashMap<i64, f64> = HashMap::new();
        if !pq.is_empty() {
            let mut st = self.db.prepare_cached("SELECT rowid, -bm25(passage_index, 1.0, ?4) FROM passage_index WHERE passage_index MATCH ?1 AND rowid BETWEEN ?2 AND ?3")?;
            let mut rows = st.query(params![pq, d.first_p, d.last_p, self.settings.weight_bigrams])?;
            while let Some(r) = rows.next()? {
                lex.insert(r.get(0)?, r.get(1)?);
            }
        }
        for id in &ids {
            if let Some(v) = known.get(id) {
                lex.insert(*id, *v);
            }
        }
        let mut cos: HashMap<i64, f64> = HashMap::new();
        {
            let mut st = self.db.prepare_cached("SELECT passage_id, vector FROM passage_vector WHERE passage_id BETWEEN ?1 AND ?2")?;
            let mut rows = st.query(params![d.first_p, d.last_p])?;
            while let Some(r) = rows.next()? {
                let v: Vec<u8> = r.get(1)?;
                cos.insert(r.get(0)?, cosine_bytes(qv, &v) as f64);
            }
        }
        Ok(order_passages(&ids, &lex, &cos, &self.settings.passage_order, self.settings.passage_order_constant))
    }


    /// A document's passages, best first, for a question (diagnostics; same order as step 7).
    pub fn passage_ranking(&mut self, question: &str, doc_id: i64) -> Result<Vec<i64>> {
        let (u, g) = self.question_terms(question)?;
        let qv = self.model.embed(question)?;
        let di = *self.doc_ix.get(&doc_id).context("unknown document")?;
        self.passage_order(di, &qv, &passage_query(&u, &g), &HashMap::new())
    }

    /// A document's passages as (passage_id, first character, end character) of its text.
    pub fn passage_spans(&self, doc_id: i64) -> Result<Vec<(i64, usize, usize)>> {
        let mut st = self.db.prepare_cached("SELECT p.passage_id, t.text FROM passage p JOIN passage_text t ON t.passage_id = p.passage_id WHERE p.doc_id = ?1 ORDER BY p.start_byte")?;
        let rows: Vec<(i64, String)> = st.query_map([doc_id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut at = 0;
        Ok(rows
            .into_iter()
            .map(|(id, t)| {
                let n = t.chars().count();
                at += n;
                (id, at - n, at)
            })
            .collect())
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
        Ok(self.projects.get(d.project).map(|p| p.name.clone()).unwrap_or_default())
    }
}

fn passage_query(u: &[String], g: &[String]) -> String {
    let mut q = Vec::new();
    if !u.is_empty() {
        q.push(format!("{{body}} : ({})", fts_or(u)));
    }
    if !g.is_empty() {
        q.push(format!("{{body_bigrams}} : ({})", fts_or(g)));
    }
    q.join(" OR ")
}

fn ms(t: Instant) -> f64 {
    t.elapsed().as_secs_f64() * 1000.0
}

/// Orders a document's passages, best first (ADR-005 step 6 and ADR-012).
/// "fused": 1/(c + rank by word score), when a word matched, plus 1/(c + rank by cosine);
/// "meaning": cosine first, word score on ties; "words": word score first, cosine on ties.
pub fn order_passages(ids: &[i64], lex: &HashMap<i64, f64>, cos: &HashMap<i64, f64>, mode: &str, c: f64) -> Vec<i64> {
    let get = |m: &HashMap<i64, f64>, id: &i64| m.get(id).copied().unwrap_or(0.0);
    let mut v = ids.to_vec();
    match mode {
        "meaning" => v.sort_by(|a, b| get(cos, b).total_cmp(&get(cos, a)).then(get(lex, b).total_cmp(&get(lex, a))).then(a.cmp(b))),
        "words" => v.sort_by(|a, b| get(lex, b).total_cmp(&get(lex, a)).then(get(cos, b).total_cmp(&get(cos, a))).then(a.cmp(b))),
        _ => {
            let rank = |m: &HashMap<i64, f64>| -> HashMap<i64, usize> {
                let mut v: Vec<i64> = ids.to_vec();
                v.sort_by(|a, b| get(m, b).total_cmp(&get(m, a)).then(a.cmp(b)));
                v.into_iter().enumerate().map(|(r, id)| (id, r)).collect()
            };
            let (rl, rc) = (rank(lex), rank(cos));
            let score = |id: &i64| {
                let l = if get(lex, id) > 0.0 { 1.0 / (c + rl[id] as f64) } else { 0.0 };
                l + 1.0 / (c + rc[id] as f64)
            };
            v.sort_by(|a, b| score(b).total_cmp(&score(a)).then(a.cmp(b)));
        }
    }
    v
}

/// The passages handed over for one document: its best `take` passages, each with `neighbours`
/// passages before and after it inside the document, in text order.
pub fn choose(order: &[i64], take: usize, neighbours: usize, first: i64, last: i64) -> Vec<i64> {
    let n = neighbours as i64;
    let mut out: Vec<i64> = order.iter().take(take).flat_map(|&p| (p - n).max(first)..=(p + n).min(last)).collect();
    out.sort_unstable();
    out.dedup();
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn m(v: &[(i64, f64)]) -> HashMap<i64, f64> {
        v.iter().copied().collect()
    }

    #[test]
    fn orders_by_meaning_or_words_or_both() {
        let ids = [1, 2, 3];
        let lex = m(&[(1, 5.0), (3, 1.0)]);
        let cos = m(&[(1, 0.2), (2, 0.9), (3, 0.5)]);
        assert_eq!(order_passages(&ids, &lex, &cos, "meaning", 10.0), [2, 3, 1]);
        assert_eq!(order_passages(&ids, &lex, &cos, "words", 10.0), [1, 3, 2]);
        // fused: 1 = 1/10 + 1/12, 2 = 1/10, 3 = 1/11 + 1/11
        assert_eq!(order_passages(&ids, &lex, &cos, "fused", 10.0), [1, 3, 2]);
    }

    #[test]
    fn choose_adds_neighbours_inside_the_document() {
        assert_eq!(choose(&[5, 9, 7], 1, 0, 1, 9), [5]);
        assert_eq!(choose(&[5, 9, 7], 2, 1, 1, 9), [4, 5, 6, 8, 9]);
        assert_eq!(choose(&[1], 1, 2, 1, 2), [1, 2]);
    }
}
