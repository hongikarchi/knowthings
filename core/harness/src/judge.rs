//! Measuring the core on the made question set's judging half (issue #39; SPEC "Settings of the
//! search", step 2). Results are written as JSON lines outside git.

use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::path::Path;
use std::time::Instant;

use anyhow::{Context, Result};
use rusqlite::Connection;
use search::answer::{Asker, Program, QuoteState};
use search::reader::Reader;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Deserialize, Clone)]
pub struct Question {
    pub qid: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub q: String,
    #[serde(default)]
    pub gold_docs: Vec<String>,
    #[serde(default)]
    pub project_ref: String,
}

pub fn judging_questions(dir: &Path, half: &str) -> Result<Vec<Question>> {
    let split: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(dir.join("split-v1.json"))?)?;
    let keep: HashSet<String> = split[half].as_array().context("split")?.iter().filter_map(|v| v.as_str().map(str::to_string)).collect();
    let mut qs = Vec::new();
    for line in std::fs::read_to_string(dir.join("questions.jsonl"))?.lines() {
        let q: Question = serde_json::from_str(line)?;
        if keep.contains(&q.qid) {
            qs.push(q);
        }
    }
    Ok(qs)
}

/// Copy groups of the gold documents, from the corpus' ids (sha256 of the file's key, 10 hex).
pub struct Gold {
    group_of_bundle: HashMap<String, i64>,
    doc_of_bundle: HashMap<String, i64>,
}

impl Gold {
    pub fn load(db: &Path) -> Result<Gold> {
        let c = Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let mut st = c.prepare("SELECT f.path, d.copy_group, d.doc_id FROM document d JOIN file f ON f.file_id = d.file_id")?;
        let mut m = HashMap::new();
        let mut docs = HashMap::new();
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let path: String = r.get(0)?;
            let key = path.replace('/', "\\");
            let h = Sha256::digest(key.as_bytes());
            let id: String = h.iter().take(5).map(|b| format!("{b:02x}")).collect();
            docs.insert(id.clone(), r.get(2)?);
            m.insert(id, r.get(1)?);
        }
        Ok(Gold { group_of_bundle: m, doc_of_bundle: docs })
    }

    pub fn groups(&self, q: &Question) -> HashSet<i64> {
        q.gold_docs.iter().filter_map(|b| self.group_of_bundle.get(b).copied()).collect()
    }
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Row {
    pub qid: String,
    pub kind: String,
    pub budget: usize,
    pub answerable: bool,
    /// answering document inside what the AI reads
    pub in_read: bool,
    pub docs_read: usize,
    pub chars: usize,
    pub search_ms: f64,
    pub embed_ms: f64,
    // filled by the answer run
    pub program: Option<String>,
    pub answered: Option<bool>,
    pub timed_out: Option<bool>,
    pub found: Option<bool>,
    /// answering document among the sources the AI names
    pub cited_gold: Option<bool>,
    pub cited: Option<usize>,
    pub answer_s: Option<f64>,
    pub first_output_s: Option<f64>,
    pub quotes: Option<usize>,
    pub quotes_exact: Option<usize>,
    pub quotes_spacing: Option<usize>,
    pub quotes_corrected: Option<usize>,
    pub quotes_removed: Option<usize>,
    pub calls: Option<usize>,
    pub errors: Option<Vec<String>>,
}

/// Runs the search (and the answer call when `asker` is given) for every question at one budget,
/// appending one JSON line per question to `out`; questions already in `out` are skipped.
#[allow(clippy::too_many_arguments)]
pub fn run(reader: &mut Reader, gold: &Gold, qs: &[Question], budget: usize, asker: Option<&Asker>, retry: bool, out: &Path, limit: f64) -> Result<()> {
    let done: HashSet<String> = std::fs::read_to_string(out)
        .unwrap_or_default()
        .lines()
        .filter_map(|l| serde_json::from_str::<Row>(l).ok())
        .filter(|r| r.budget == budget)
        .map(|r| r.qid)
        .collect();
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(out)?;
    reader.settings.reading_budget_chars = budget;
    for (i, q) in qs.iter().enumerate() {
        if done.contains(&q.qid) {
            continue;
        }
        let t = Instant::now();
        let r = reader.search(&q.q, 2026)?;
        let search_ms = t.elapsed().as_secs_f64() * 1000.0;
        let g = gold.groups(q);
        let answerable = q.kind != "D-unanswerable";
        let read_groups: HashSet<i64> = r.picked.iter().filter_map(|p| reader.copy_group(p.doc_id)).collect();
        let mut row = Row {
            qid: q.qid.clone(),
            kind: q.kind.clone(),
            budget,
            answerable,
            in_read: answerable && g.iter().any(|x| read_groups.contains(x)),
            docs_read: read_groups.len(),
            chars: r.chars,
            search_ms,
            embed_ms: r.timings.embed_ms,
            program: None,
            answered: None,
            timed_out: None,
            found: None,
            cited_gold: None,
            cited: None,
            answer_s: None,
            first_output_s: None,
            quotes: None,
            quotes_exact: None,
            quotes_spacing: None,
            quotes_corrected: None,
            quotes_removed: None,
            calls: None,
            errors: None,
        };
        if let Some(a) = asker {
            // the 30 seconds run from the question, so the search's time counts
            let mut o = a.answer(reader, &q.q, &r, limit - search_ms / 1000.0)?;
            let mut extra_s = 0.0;
            if retry && o.answer.as_ref().is_some_and(|x| !x.found) {
                // the retry: other words, the search again, the answer again; all of it counted
                let t = Instant::now();
                let (words, call) = a.widen(&q.q, limit);
                let r2 = reader.search_wider(&q.q, &words, 2026)?;
                let mut o2 = a.answer(reader, &q.q, &r2, limit)?;
                extra_s = t.elapsed().as_secs_f64() - o2.seconds;
                o2.calls.splice(0..0, call.into_iter().chain(o.calls.drain(..)));
                o2.seconds += o.seconds;
                o = o2;
            }
            let count = |s: QuoteState| o.quotes.iter().filter(|x| x.state == s).count();
            row.program = o.calls.iter().rev().find(|c| c.ok).map(|c| format!("{:?}", c.program));
            row.answered = Some(o.answer.is_some());
            row.timed_out = Some(o.timed_out);
            row.found = o.answer.as_ref().map(|x| x.found);
            row.cited_gold = Some(answerable && o.cited.iter().filter_map(|d| reader.copy_group(*d)).any(|x| g.contains(&x)));
            row.cited = Some(o.cited.len());
            row.answer_s = Some(o.seconds + extra_s + search_ms / 1000.0);
            row.first_output_s = o.calls.first().and_then(|c| c.first_output_seconds);
            row.quotes = Some(o.quotes.len());
            row.quotes_exact = Some(count(QuoteState::Exact));
            row.quotes_spacing = Some(count(QuoteState::SpacingOnly));
            row.quotes_corrected = Some(count(QuoteState::Corrected));
            row.quotes_removed = Some(count(QuoteState::Removed));
            row.calls = Some(o.calls.len());
            let errs: Vec<String> = o.calls.iter().filter_map(|c| c.error.clone()).collect();
            row.errors = (!errs.is_empty()).then_some(errs);
        }
        writeln!(f, "{}", serde_json::to_string(&row)?)?;
        f.flush()?;
        eprintln!("{budget} {} of {}: {} in_read={} cited={:?} {:.1} s", i + 1, qs.len(), q.qid, row.in_read, row.cited_gold, row.answer_s.unwrap_or(search_ms / 1000.0));
    }
    Ok(())
}

pub fn asker(program: &str, workdir: &Path) -> Asker {
    let mut a = Asker::default_programs(workdir);
    a.allow_more = program.ends_with("+more");
    a.programs = match program.split('+').next().unwrap_or("") {
        "codex" => vec![Program::Codex],
        "claude" => vec![Program::Claude],
        _ => vec![Program::Claude, Program::Codex],
    };
    a
}

/// One question's passage diagnosis (ADR-012).
#[derive(Serialize)]
pub struct PassageRow {
    pub qid: String,
    pub kind: String,
    pub budget: usize,
    /// answering document inside what the AI reads
    pub doc_read: bool,
    /// answering passage (the one the question was made from, or a twin) inside what the AI reads
    pub passage_read: bool,
    /// the question has a gold passage at all (A questions)
    pub has_gold_passage: bool,
    pub chars: usize,
    pub docs_read: usize,
    /// for the read answering document: its place in the fused order (0 = first)
    pub doc_rank: Option<usize>,
    pub doc_passages: Option<usize>,
    /// best place of an answering passage in the document's passage order (0 = first)
    pub gold_passage_rank: Option<usize>,
    /// passages between the nearest handed passage and the nearest answering passage
    pub distance: Option<usize>,
}

/// passages <db> <build> <questions dir> <gold spans tsv> <budget> <out.jsonl>
pub fn passages(reader: &mut Reader, gold: &Gold, qs: &[Question], spans_file: &Path, budget: usize, out: &Path) -> Result<()> {
    // gold spans: qid -> (doc_id, copy group, start, end) in characters
    let mut spans: HashMap<String, Vec<(i64, i64, usize, usize)>> = HashMap::new();
    for line in std::fs::read_to_string(spans_file)?.lines() {
        let f: Vec<&str> = line.split('\t').collect();
        let (Some(&d), Some(&g)) = (gold.doc_of_bundle.get(f[1]), gold.group_of_bundle.get(f[1])) else { continue };
        spans.entry(f[0].to_string()).or_default().push((d, g, f[2].parse()?, f[3].parse()?));
    }
    reader.settings.reading_budget_chars = budget;
    let mut w = std::fs::File::create(out)?;
    for q in qs.iter().filter(|q| q.kind != "D-unanswerable") {
        let r = reader.search(&q.q, 2026)?;
        let g = gold.groups(q);
        let gs = spans.get(&q.qid).cloned().unwrap_or_default();
        let mut row = PassageRow {
            qid: q.qid.clone(),
            kind: q.kind.clone(),
            budget,
            doc_read: false,
            passage_read: false,
            has_gold_passage: !gs.is_empty(),
            chars: r.chars,
            docs_read: r.picked.iter().map(|p| p.doc_id).collect::<HashSet<_>>().len(),
            doc_rank: None,
            doc_passages: None,
            gold_passage_rank: None,
            distance: None,
        };
        let mut read_docs: Vec<i64> = Vec::new();
        for p in &r.picked {
            if !read_docs.contains(&p.doc_id) {
                read_docs.push(p.doc_id);
            }
        }
        for &x in &read_docs {
            let Some(gx) = reader.copy_group(x) else { continue };
            if !g.contains(&gx) {
                continue;
            }
            row.doc_read = true;
            let pspans = reader.passage_spans(x)?;
            let golds: Vec<usize> = pspans
                .iter()
                .enumerate()
                .filter(|(_, (_, a, b))| gs.iter().any(|&(_, sg, s, e)| sg == gx && *a < e && *b > s))
                .map(|(i, _)| i)
                .collect();
            let handed: Vec<usize> = pspans.iter().enumerate().filter(|(_, (id, _, _))| r.picked.iter().any(|p| p.passage_id == *id)).map(|(i, _)| i).collect();
            if golds.iter().any(|i| handed.contains(i)) {
                row.passage_read = true;
            }
            if row.doc_rank.is_none() && !golds.is_empty() {
                let order = reader.passage_ranking(&q.q, x)?;
                row.doc_rank = r.ranked.iter().position(|d| *d == x);
                row.doc_passages = Some(pspans.len());
                row.gold_passage_rank = golds.iter().filter_map(|&i| order.iter().position(|id| *id == pspans[i].0)).min();
                row.distance = golds.iter().flat_map(|&i| handed.iter().map(move |&h| i.abs_diff(h))).min();
            }
        }
        writeln!(w, "{}", serde_json::to_string(&row)?)?;
    }
    Ok(())
}

/// One question's document recall diagnosis (ADR-013).
#[derive(Serialize)]
pub struct RecallRow {
    pub qid: String,
    pub kind: String,
    pub project_ref: String,
    /// gold documents found in the database
    pub gold_in_db: usize,
    /// best place (0 = first) of an answering document in each list, by copy group
    pub word_rank: Option<usize>,
    pub meaning_rank: Option<usize>,
    pub fused_rank: Option<usize>,
    pub in_read: bool,
    /// a version (same project, same file-name skeleton) of an answering document is read
    pub version_read: bool,
    pub docs_read: usize,
    /// the project step's best project is the answering document's project
    pub top_project_right: Option<bool>,
    pub top_project_score: Option<f64>,
}

/// Best place (0 = first) of an answering copy group in a list, copies counted once.
fn best_rank(groups: impl Iterator<Item = i64>, gold: &HashSet<i64>) -> Option<usize> {
    let mut seen = HashSet::new();
    groups.filter(|c| seen.insert(*c)).position(|c| gold.contains(&c))
}

/// recall <db> <build> <questions dir> <out.jsonl>: where the answering documents rank.
pub fn recall(reader: &mut Reader, gold: &Gold, qs: &[Question], out: &Path) -> Result<()> {
    let versions: HashMap<i64, i64> = reader
        .store
        .catalogue()
        .prepare("SELECT doc_id, version_group FROM document WHERE version_group IS NOT NULL")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let mut w = std::fs::File::create(out)?;
    for q in qs.iter().filter(|q| q.kind != "D-unanswerable") {
        let r = reader.search(&q.q, 2026)?;
        let g = gold.groups(q);
        let gold_docs: Vec<i64> = q.gold_docs.iter().filter_map(|b| gold.doc_of_bundle.get(b).copied()).collect();
        let rank = |list: &[i64]| best_rank(list.iter().filter_map(|d| reader.copy_group(*d)), &g);
        let read: Vec<i64> = r.picked.iter().map(|p| p.doc_id).collect();
        let gold_versions: HashSet<i64> = gold_docs.iter().filter_map(|d| versions.get(d).copied()).collect();
        let gold_projects: HashSet<i64> = gold_docs.iter().filter_map(|d| reader.project_id_of(*d)).collect();
        let row = RecallRow {
            qid: q.qid.clone(),
            kind: q.kind.clone(),
            project_ref: q.project_ref.clone(),
            gold_in_db: gold_docs.len(),
            word_rank: rank(&r.word_list),
            meaning_rank: rank(&r.meaning_list),
            fused_rank: rank(&r.ranked),
            in_read: read.iter().filter_map(|d| reader.copy_group(*d)).any(|c| g.contains(&c)),
            version_read: read.iter().filter_map(|d| versions.get(d).copied()).any(|v| gold_versions.contains(&v)),
            docs_read: read.iter().collect::<HashSet<_>>().len(),
            top_project_right: r.top_project.map(|(p, _)| gold_projects.contains(&p)),
            top_project_score: r.top_project.map(|(_, v)| v),
        };
        writeln!(w, "{}", serde_json::to_string(&row)?)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn best_rank_counts_copies_once() {
        let gold = HashSet::from([7, 9]);
        // 3 appears twice (a copy), so 7 is in the third place
        assert_eq!(best_rank([3, 3, 5, 7, 9].into_iter(), &gold), Some(2));
        assert_eq!(best_rank([9, 3].into_iter(), &gold), Some(0));
    }

    #[test]
    fn best_rank_is_none_when_the_document_is_not_listed() {
        let gold = HashSet::from([7]);
        assert_eq!(best_rank([1, 2, 3].into_iter(), &gold), None);
        assert_eq!(best_rank([1].into_iter(), &HashSet::new()), None);
    }
}
