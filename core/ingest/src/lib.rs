//! The keeper's core: what an update reads, writes and publishes, and what the keeper's window asks.

pub mod bundle;
pub mod convert;
pub mod fill;
pub mod passages;
pub mod publish;
pub mod queries;
pub mod walk;
pub mod delta;
pub mod index;
pub mod extract;
pub mod reuse;
mod first_build;

pub use first_build::{Options, Report, Vectors, build};

use std::path::Path;
use std::sync::LazyLock;

use anyhow::Result;
use common::analyzer::{Analyzer, join_terms};
use common::layout::stable_id;
use regex::Regex;
use rusqlite::{Connection, OptionalExtension, params};

// The chain may include paths. Never forward it to the API or shared diagnostics.
pub fn log_failure(step: &str, err: &anyhow::Error) {
    use std::io::Write;
    if let Some(home) = std::env::var_os("KNOWTHINGS_HOME")
        && let Ok(mut log) = std::fs::OpenOptions::new().create(true).append(true).open(Path::new(&home).join("keeper.log"))
    {
        let _ = writeln!(log, "{} {step}: {err:#}", now_iso());
    }
}

static EXT_SUFFIX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\.[A-Za-z0-9]{1,5}$").unwrap());
static NAME_SEP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[_\-\.\(\)\[\]]+").unwrap());
static FOLDER_SEP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\\/_\-\.\(\)\[\]]+").unwrap());
static VERSION_NOISE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(\d+|v\d+|rev\w*|final|최종|수정|사본|copy|복사본|\(\d+\)|[\s\-_\.\(\)\[\],~]+)").unwrap()
});

pub struct DocOut {
    doc_id: i64,
    bundle_id: String,
    file_id: i64,
    project_id: Option<i64>,
    part: Option<String>,
    date: Option<String>,
    prec: Option<&'static str>,
    kind: String,
    pages: Option<i64>,
    text: String,
    passages: Vec<passages::Passage>,
    idx_name: String,
    idx_folder: String,
    idx_head: String,
    p_body: Vec<String>,
    p_grams: Vec<String>,
    copy_key: [u8; 32],
    version_key: Option<String>,
}

fn doc_id(path: &str, part: Option<&str>) -> i64 {
    part.map_or_else(|| stable_id(path), |p| stable_id(&format!("{path}\0{p}")))
}

/// The three columns of `document_index`: file name, folder path, first line.
fn name_words(analyzer: &Analyzer, name: &str, folder: &str, head: &str) -> Result<[String; 3]> {
    let words = |text: &str| -> Result<String> {
        Ok(join_terms(analyzer.terms(text)?.iter().map(|t| t.form.as_str())))
    };
    let stem = EXT_SUFFIX.replace(name, "");
    Ok([words(&NAME_SEP.replace_all(&stem, " "))?, words(&FOLDER_SEP.replace_all(folder, " "))?, words(head)?])
}

#[allow(clippy::too_many_arguments)]
fn prepare_doc(
    analyzer: &Analyzer, path: &str, name: &str, folder_field: &str, head: &str, project_id: Option<i64>,
    part: Option<String>, date: Option<String>, prec: Option<&'static str>, kind: String, pages: Option<i64>,
    text: String, bundle_id: String, known: bool,
) -> Result<DocOut> {
    let file_id = stable_id(path);
    let ps = passages::passages(&text);
    // `known`: another document already brought this text, so its words are not needed again
    let terms = if known { Vec::new() } else { analyzer.text_terms(&text)? };
    let mut p_body = vec![Vec::new(); ps.len()];
    let mut p_grams = vec![Vec::new(); ps.len()];
    let mut k = 0;
    for t in &terms {
        while k + 1 < ps.len() && t.byte >= ps[k].end {
            k += 1;
        }
        if ps.is_empty() {
            break;
        }
        p_body[k].push(t.form.as_str());
        if let Some(g) = &t.gram {
            p_grams[k].push(g.as_str());
        }
    }
    let [idx_name, idx_folder, idx_head] = name_words(analyzer, name, folder_field, head)?;
    let copy_key = index::copy_key(&text);
    let version_key = index::version(name, project_id);
    Ok(DocOut {
        doc_id: doc_id(path, part.as_deref()),
        part,
        bundle_id,
        file_id,
        project_id,
        date,
        prec,
        kind,
        pages,
        idx_name,
        idx_folder,
        idx_head,
        p_body: p_body.into_iter().map(join_terms).collect(),
        p_grams: p_grams.into_iter().map(join_terms).collect(),
        passages: ps,
        text,
        copy_key,
        version_key,
    })
}

/// Writes a document. Its text and passages are written only when no other document brought them
/// (ADR-019); returns the ids of its passages in order. Needs `index::LOCAL_SQL` attached.
fn insert_doc(tx: &Connection, d: &DocOut, next_passage: &mut i64) -> Result<Vec<i64>> {
    let key = index::text_key(&d.text);
    let known: Option<i64> =
        tx.prepare_cached("SELECT text_id FROM local.text_key WHERE hash=?")?.query_row([key], |r| r.get(0)).optional()?;
    let (text, passages) = if let Some(text) = known {
        let passages = tx
            .prepare_cached("SELECT passage_id FROM passage_place WHERE text_id=? ORDER BY start_byte")?
            .query_map([text], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        (text, passages)
    } else {
        tx.prepare_cached("INSERT INTO document_text (char_count, byte_count) VALUES (?,?)")?
            .execute(params![d.text.chars().count() as i64, d.text.len() as i64])?;
        let text = tx.last_insert_rowid();
        tx.prepare_cached("INSERT INTO local.text_key VALUES (?,?)")?.execute(params![text, key])?;
        let mut passages = Vec::with_capacity(d.passages.len());
        for (k, ps) in d.passages.iter().enumerate() {
            let body = &d.text[ps.start..ps.end];
            let key = index::text_key(body);
            let known: Option<i64> = tx
                .prepare_cached("SELECT passage_id FROM local.passage_key WHERE hash=?")?
                .query_row([key], |r| r.get(0))
                .optional()?;
            let id = known.unwrap_or(*next_passage);
            if known.is_none() {
                *next_passage += 1;
                tx.prepare_cached("INSERT INTO passage VALUES (?,?)")?.execute(params![id, body])?;
                tx.prepare_cached("INSERT INTO passage_index (rowid, body, body_bigrams) VALUES (?,?,?)")?
                    .execute(params![id, d.p_body[k], d.p_grams[k]])?;
                tx.prepare_cached("INSERT INTO local.passage_key VALUES (?,?)")?.execute(params![id, key])?;
            }
            tx.prepare_cached("INSERT INTO passage_place VALUES (?,?,?)")?.execute(params![text, ps.start as i64, id])?;
            passages.push(id);
        }
        (text, passages)
    };
    tx.prepare_cached(
        "INSERT INTO document (doc_id, file_id, part, project_id, date, date_precision, kind, pages, text_id, copy_group, version_group) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?1,NULL)",
    )?
    .execute(params![d.doc_id, d.file_id, d.part, d.project_id, d.date, d.prec, d.kind, d.pages, text])?;
    tx.prepare_cached("INSERT INTO document_index (rowid, file_name, folder_path, first_line) VALUES (?,?,?,?)")?
        .execute(params![d.doc_id, d.idx_name, d.idx_folder, d.idx_head])?;
    Ok(passages)
}

/// Now in UTC, to the second.
fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_skeleton_drops_numbers_and_marks() {
        assert_eq!(VERSION_NOISE.replace_all("견적서_v2_최종(1)", ""), "견적서");
    }
}
