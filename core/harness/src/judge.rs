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
}

impl Gold {
    pub fn load(db: &Path) -> Result<Gold> {
        let c = Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let mut st = c.prepare("SELECT f.path, d.copy_group FROM document d JOIN file f ON f.file_id = d.file_id")?;
        let mut m = HashMap::new();
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let path: String = r.get(0)?;
            let key = path.replace('/', "\\");
            let h = Sha256::digest(key.as_bytes());
            let id: String = h.iter().take(5).map(|b| format!("{b:02x}")).collect();
            m.insert(id, r.get(1)?);
        }
        Ok(Gold { group_of_bundle: m })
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
pub fn run(reader: &mut Reader, gold: &Gold, qs: &[Question], budget: usize, asker: Option<&Asker>, out: &Path, limit: f64) -> Result<()> {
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
            let o = a.answer(reader, &q.q, &r, limit - search_ms / 1000.0)?;
            let count = |s: QuoteState| o.quotes.iter().filter(|x| x.state == s).count();
            row.program = o.calls.iter().rev().find(|c| c.ok).map(|c| format!("{:?}", c.program));
            row.answered = Some(o.answer.is_some());
            row.timed_out = Some(o.timed_out);
            row.found = o.answer.as_ref().map(|x| x.found);
            row.cited_gold = Some(answerable && o.cited.iter().filter_map(|d| reader.copy_group(*d)).any(|x| g.contains(&x)));
            row.cited = Some(o.cited.len());
            row.answer_s = o.calls.first().map(|c| c.seconds + search_ms / 1000.0);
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
    a.programs = match program {
        "codex" => vec![Program::Codex],
        "claude" => vec![Program::Claude],
        _ => vec![Program::Claude, Program::Codex],
    };
    a
}
