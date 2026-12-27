//! The builder: writes the database of `contracts/database.sql` from the handover corpus.
//!
//! Projects, aliases, cards, every file with its read state and reason, documents, passages cut on
//! line ends, the two word indexes, and the meaning vectors as bytes and bits.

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

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::time::Instant;

use anyhow::{Context, Result, bail};
use common::analyzer::{Analyzer, join_terms};
use common::layout::{DATABASE_SQL, LAYOUT_VERSION, normalize_alias, stable_id};
use common::model::{DIMS, Model};
use common::vectors::{BITS_BLOCK_PASSAGES, BITS_BYTES, BITS_METHOD, BYTES_METHOD, to_bits, to_bytes};
use rayon::prelude::*;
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


use bundle::{ProjectSource, date_of, doc_text, is_resource_fork, reason_of, read_project};

static CODE_PREFIX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\d{2,4}[\-_ ]*").unwrap());
static EXT_SUFFIX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\.[A-Za-z0-9]{1,5}$").unwrap());
static NAME_SEP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[_\-\.\(\)\[\]]+").unwrap());
static FOLDER_SEP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\\/_\-\.\(\)\[\]]+").unwrap());
static CARD_REF: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\s*\[[^\]]*\]").unwrap());
static VERSION_NOISE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(\d+|v\d+|rev\w*|final|최종|수정|사본|copy|복사본|\(\d+\)|[\s\-_\.\(\)\[\],~]+)").unwrap()
});

/// Where the meaning vectors of the passages come from.
pub enum Vectors {
    /// Embed every passage with this model (the keeper's GPU build).
    Model { model_file: PathBuf, tokenizer_file: PathBuf, device: common::model::Device, batch: usize },
    /// Take vectors already made by the same model for the same passages: an `.npy` of float16
    /// rows and a list of `bundle id \t start \t end` (characters) per row.
    Import { npy: PathBuf, order: PathBuf },
    /// No vectors (tests).
    None,
}

pub struct Options {
    pub corpus_dir: PathBuf,
    pub kiwi_dir: PathBuf,
    pub out: PathBuf,
    pub vectors: Vectors,
    pub model_name: String,
    pub model_version: String,
    /// Only the first n projects (for a quick run).
    pub limit_projects: Option<usize>,
}

#[derive(Default, Debug, serde::Serialize)]
pub struct Report {
    pub projects: usize,
    pub files: usize,
    pub files_read: usize,
    pub documents: usize,
    pub passages: usize,
    pub seconds_text_and_index: f64,
    pub seconds_vectors: f64,
    pub seconds_total: f64,
    pub bytes: u64,
}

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

struct FileOut {
    file_id: i64,
    path: String,
    folder: String,
    name: String,
    ext: String,
    read: bool,
    reason: Option<&'static str>,
    date: Option<String>,
    prec: Option<&'static str>,
}

struct ProjectOut {
    src: ProjectSource,
    project_id: i64,
    files: Vec<FileOut>,
    docs: Vec<DocOut>,
}

pub fn build(opt: &Options) -> Result<Report> {
    let t0 = Instant::now();
    let root = &opt.corpus_dir;
    let bundle_dir = root.join("bundle_v0.7b");
    let built = std::fs::read_to_string(bundle_dir.join("BUILD.json")).unwrap_or_default();
    let built_at: String = serde_json::from_str::<serde_json::Value>(&built)
        .ok()
        .and_then(|v| v["built_at"].as_str().map(|s| format!("{s}+09:00")))
        .unwrap_or_else(|| "1970-01-01T00:00:00+00:00".into());
    let mut slugs: Vec<String> = std::fs::read_dir(&bundle_dir)?
        .filter_map(|e| e.ok())
        .filter(|e| e.path().join("bundle.md").is_file())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect();
    slugs.sort();
    if let Some(n) = opt.limit_projects {
        slugs.truncate(n);
    }
    let aliases = read_aliases(&root.join("names_v1").join("aliases.jsonl"))?;
    let cards = read_cards(&root.join("cq").join("cards_table.jsonl"))?;
    let analyzer = Analyzer::load(&opt.kiwi_dir)?;

    if opt.out.exists() {
        std::fs::remove_file(&opt.out)?;
    }
    let mut db = Connection::open(&opt.out)?;
    db.execute_batch("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -1000000;")?;
    db.execute_batch(DATABASE_SQL)?;
    db.execute_batch("ATTACH ':memory:' AS local")?;
    db.execute_batch(index::LOCAL_SQL)?;

    let mut rep = Report::default();
    let mut next_passage: i64 = 1;
    // per passage: (bundle id, char span) for importing vectors, and the embedded byte span
    let mut passage_keys: Vec<(String, usize, usize)> = Vec::new();
    let mut copy_keys: Vec<(i64, [u8; 32])> = Vec::new();
    let mut version_keys: Vec<(i64, String)> = Vec::new();
    let mut bundle_to_doc: HashMap<String, i64> = HashMap::new();
    let mut card_rows = Vec::new();

    for chunk in slugs.chunks(32) {
        let outs: Vec<ProjectOut> = chunk
            .par_iter()
            .map(|slug| process_project(&bundle_dir, slug, &analyzer))
            .collect::<Result<_>>()?;
        let tx = db.transaction()?;
        for p in outs {
            write_project(&tx, &p, &aliases, &cards, &built_at, &mut next_passage, &mut passage_keys, &mut card_rows)?;
            rep.projects += 1;
            rep.files += p.files.len();
            rep.files_read += p.files.iter().filter(|f| f.read).count();
            rep.documents += p.docs.len();
            for d in &p.docs {
                copy_keys.push((d.doc_id, d.copy_key));
                if let Some(k) = &d.version_key {
                    version_keys.push((d.doc_id, k.clone()));
                }
                bundle_to_doc.insert(d.bundle_id.clone(), d.doc_id);
            }
        }
        tx.commit()?;
        eprintln!("text and index: {} of {} projects, {:.0} s", rep.projects, slugs.len(), t0.elapsed().as_secs_f64());
    }
    rep.passages = (next_passage - 1) as usize;

    // copies and versions, across the whole corpus
    let tx = db.transaction()?;
    {
        let mut first: HashMap<[u8; 32], i64> = HashMap::new();
        for (d, k) in &copy_keys {
            let e = first.entry(*k).or_insert(*d);
            *e = (*e).min(*d);
        }
        let mut st = tx.prepare("UPDATE document SET copy_group = ?1 WHERE doc_id = ?2")?;
        for (d, k) in &copy_keys {
            if first[k] != *d {
                st.execute(params![first[k], d])?;
            }
        }
        let mut groups: HashMap<&str, Vec<i64>> = HashMap::new();
        for (d, k) in &version_keys {
            groups.entry(k.as_str()).or_default().push(*d);
        }
        let mut st = tx.prepare("UPDATE document SET version_group = ?1 WHERE doc_id = ?2")?;
        for ds in groups.values().filter(|ds| ds.len() > 1) {
            let g = *ds.iter().min().unwrap();
            for d in ds {
                st.execute(params![g, d])?;
            }
        }
        // cards and the documents they rest on
        let mut ins = tx.prepare("INSERT INTO card (project_id, field, text) VALUES (?1, ?2, ?3)")?;
        let mut src = tx.prepare("INSERT OR IGNORE INTO card_source (card_id, doc_id) VALUES (?1, ?2)")?;
        for (pid, field, text, ids) in &card_rows {
            ins.execute(params![pid, field, text])?;
            let cid = tx.last_insert_rowid();
            for b in ids {
                if let Some(d) = bundle_to_doc.get(b) {
                    src.execute(params![cid, d])?;
                }
            }
        }
    }
    tx.commit()?;
    rep.seconds_text_and_index = t0.elapsed().as_secs_f64();

    let tv = Instant::now();
    write_vectors(&mut db, &opt.vectors, &passage_keys)?;
    rep.seconds_vectors = tv.elapsed().as_secs_f64();

    let tx = db.transaction()?;
    {
        let mut m = tx.prepare("INSERT INTO meta (key, value) VALUES (?1, ?2)")?;
        let now = now_iso();
        let read_up_to = built_at.get(..10).unwrap_or("1970-01-01").to_string();
        let rows: Vec<(&str, String)> = vec![
            ("layout_version", LAYOUT_VERSION.into()),
            ("built_at", now),
            ("read_up_to", read_up_to),
            ("archive_root", r"\\Lifethings".into()),
            ("analyzer_name", "kiwi".into()),
            ("analyzer_version", analyzer.version().into()),
            ("analyzer_settings", analyzer.settings_json()),
            ("model_name", opt.model_name.clone()),
            ("model_version", opt.model_version.clone()),
            ("vector_dims", DIMS.to_string()),
            ("vector_bytes_method", BYTES_METHOD.into()),
            ("vector_bits_method", BITS_METHOD.into()),
            ("bits_block_passages", BITS_BLOCK_PASSAGES.to_string()),
            ("count_projects", rep.projects.to_string()),
            ("count_files", rep.files.to_string()),
            ("count_files_read", rep.files_read.to_string()),
            ("count_documents", rep.documents.to_string()),
            ("count_passages", rep.passages.to_string()),
        ];
        for (k, v) in rows {
            m.execute(params![k, v])?;
        }
    }
    tx.commit()?;
    db.execute_batch("PRAGMA optimize; VACUUM;")?;
    drop(db);
    rep.seconds_total = t0.elapsed().as_secs_f64();
    rep.bytes = std::fs::metadata(&opt.out)?.len();
    Ok(rep)
}

fn process_project(bundle_dir: &Path, slug: &str, analyzer: &Analyzer) -> Result<ProjectOut> {
    let src = read_project(bundle_dir, slug)?;
    let project_id = stable_id(&format!("project/{}", src.candidate));
    let body = std::fs::read(bundle_dir.join(slug).join("body.md")).unwrap_or_default();
    let mut files = Vec::new();
    let mut docs = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for (d, read) in src.body_docs.iter().map(|d| (d, true)).chain(src.ledger_docs.iter().map(|d| (d, false))) {
        let Some(key) = d.get("key") else { continue };
        if is_resource_fork(key) || !seen.insert(key.clone()) {
            continue;
        }
        let path = key.replace('\\', "/");
        let file_id = stable_id(&path);
        let name = d.get("name").cloned().unwrap_or_else(|| path.rsplit('/').next().unwrap_or("").to_string());
        let folder = path.rsplit_once('/').map(|(f, _)| f.to_string()).unwrap_or_default();
        let ext = d.get("ext").map(|e| e.to_lowercase()).filter(|e| e != "-").unwrap_or_default();
        let (date, prec) = date_of(d.get("date"));
        let status = d.get("status").map(String::as_str).unwrap_or("");
        files.push(FileOut {
            file_id,
            path: path.clone(),
            folder,
            name: name.clone(),
            ext: ext.clone(),
            read,
            reason: if read { None } else { Some(reason_of(status, &ext)) },
            date: date.clone(),
            prec,
        });
        if !read {
            continue;
        }
        let off: usize = d.get("off").and_then(|v| v.parse().ok()).unwrap_or(0);
        let len: usize = d.get("len").and_then(|v| v.parse().ok()).unwrap_or(0);
        let text = doc_text(&body, off, len);
        docs.push(prepare_doc(
            analyzer, &path, &name, d.get("folder").map_or("",String::as_str),
            d.get("head").map_or("",String::as_str), Some(project_id), None, date, prec, ext,
            d.get("pages").and_then(|v| v.parse().ok()), text, d.get("id").cloned().unwrap_or_default(), false,
        )?);
    }
    Ok(ProjectOut { src, project_id, files, docs })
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

type CardRow = (i64, String, String, Vec<String>);
/// A card field: (field, text, bundle ids it rests on).
type CardField = (String, String, Vec<String>);

#[allow(clippy::too_many_arguments)]
fn write_project(
    tx: &rusqlite::Transaction,
    p: &ProjectOut,
    aliases: &HashMap<String, Vec<String>>,
    cards: &HashMap<String, Vec<CardField>>,
    built_at: &str,
    next_passage: &mut i64,
    passage_keys: &mut Vec<(String, usize, usize)>,
    card_rows: &mut Vec<CardRow>,
) -> Result<()> {
    let name = CODE_PREFIX.replace(&p.src.candidate, "").to_string();
    let card = cards.get(&p.src.slug);
    let field = |f: &str| card.and_then(|c| c.iter().find(|(k, _, _)| k == f).map(|(_, t, _)| t.clone()));
    tx.execute(
        "INSERT INTO project (project_id, folder_name, name, start_month, period, use, size, client_kind) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
        params![p.project_id, p.src.candidate, if name.is_empty() { &p.src.candidate } else { &name }, p.src.code_month, field("시기"), field("용도"), field("규모"), field("건축주 유형")],
    )?;
    let mut al = tx.prepare_cached("INSERT OR IGNORE INTO project_alias (alias, alias_written, project_id, source) VALUES (?1,?2,?3,?4)")?;
    let mut names = vec![(p.src.candidate.clone(), "folder"), (name.clone(), "name")];
    for a in aliases.get(&p.src.candidate).into_iter().flatten() {
        names.push((a.clone(), "names_v1"));
    }
    for (written, source) in names {
        let n = normalize_alias(&written);
        if !n.is_empty() {
            al.execute(params![n, written, p.project_id, source])?;
        }
    }
    if let Some(c) = card {
        for (f, t, ids) in c {
            card_rows.push((p.project_id, f.clone(), t.clone(), ids.clone()));
        }
    }
    let mut fs = tx.prepare_cached(
        "INSERT OR IGNORE INTO file (file_id, project_id, path, folder, name, extension, size_bytes, modified_at, state, reason, date, date_precision) VALUES (?1,?2,?3,?4,?5,?6,0,?7,?8,?9,?10,?11)",
    )?;
    for f in &p.files {
        fs.execute(params![f.file_id, p.project_id, f.path, f.folder, f.name, f.ext, built_at, if f.read { "read" } else { "not_read" }, f.reason, f.date, f.prec])?;
    }
    for d in &p.docs {
        // ids are given in order, so a passage is new exactly when its id is past the known keys
        for (id, ps) in insert_doc(tx, d, next_passage)?.into_iter().zip(&d.passages) {
            if id as usize > passage_keys.len() {
                passage_keys.push((d.bundle_id.clone(), ps.chars.0, ps.chars.1));
            }
        }
    }
    Ok(())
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

fn write_vectors(db: &mut Connection, how: &Vectors, keys: &[(String, usize, usize)]) -> Result<()> {
    let n = keys.len();
    let mut bits = vec![0u8; n * BITS_BYTES];
    match how {
        Vectors::None => return Ok(()),
        Vectors::Import { npy, order } => {
            let (data, rows, dims) = read_npy_f16(npy)?;
            if dims != DIMS {
                bail!("{} has {dims} dimensions", npy.display());
            }
            let mut row_of: HashMap<(String, usize, usize), usize> = HashMap::with_capacity(rows);
            for (i, line) in std::fs::read_to_string(order)?.lines().enumerate() {
                let mut it = line.split('\t');
                let (Some(b), Some(s), Some(e)) = (it.next(), it.next(), it.next()) else { continue };
                row_of.insert((b.to_string(), s.parse()?, e.parse()?), i);
            }
            let tx = db.transaction()?;
            {
                let mut st = tx.prepare("INSERT INTO passage_vector (passage_id, vector) VALUES (?1, ?2)")?;
                let mut missing = 0usize;
                for (i, k) in keys.iter().enumerate() {
                    let Some(&r) = row_of.get(k) else {
                        missing += 1;
                        continue;
                    };
                    let v: Vec<f32> = (0..DIMS).map(|j| f16_to_f32(data[r * DIMS + j])).collect();
                    st.execute(params![(i + 1) as i64, to_bytes(&v)])?;
                    bits[i * BITS_BYTES..(i + 1) * BITS_BYTES].copy_from_slice(&to_bits(&v));
                }
                if missing > 0 {
                    bail!("{missing} of {n} passages have no imported vector: the cut differs from the vectors' passages");
                }
            }
            tx.commit()?;
        }
        Vectors::Model { model_file, tokenizer_file, device, batch } => {
            let mut model = Model::load(model_file, tokenizer_file, 8, *device)?;
            let t = Instant::now();
            let mut done = 0;
            let ids: Vec<i64> = (1..=n as i64).collect();
            for block in ids.chunks(20_000) {
                let texts: Vec<(i64, String)> = {
                    let mut st = db.prepare("SELECT passage_id, text FROM passage WHERE passage_id BETWEEN ?1 AND ?2 ORDER BY passage_id")?;
                    st.query_map(params![block[0], block[block.len() - 1]], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))?.collect::<rusqlite::Result<_>>()?
                };
                // longest first in batches of similar length, as the study's encoder did
                let mut order: Vec<usize> = (0..texts.len()).collect();
                order.sort_by_key(|&i| std::cmp::Reverse(texts[i].1.len()));
                let tx = db.transaction()?;
                {
                    let mut st = tx.prepare("INSERT INTO passage_vector (passage_id, vector) VALUES (?1, ?2)")?;
                    for b in order.chunks(*batch) {
                        let refs: Vec<&str> = b.iter().map(|&i| texts[i].1.trim()).collect();
                        for (&i, v) in b.iter().zip(model.embed(&refs)?) {
                            let id = texts[i].0;
                            st.execute(params![id, to_bytes(&v)])?;
                            let k = (id - 1) as usize;
                            bits[k * BITS_BYTES..(k + 1) * BITS_BYTES].copy_from_slice(&to_bits(&v));
                        }
                    }
                }
                tx.commit()?;
                done += block.len();
                eprintln!("vectors: {done} of {n}, {:.0} s", t.elapsed().as_secs_f64());
            }
        }
    }
    let tx = db.transaction()?;
    {
        let mut st = tx.prepare("INSERT INTO passage_bits (first_passage_id, bits) VALUES (?1, ?2)")?;
        for (b, chunk) in bits.chunks(BITS_BLOCK_PASSAGES * BITS_BYTES).enumerate() {
            st.execute(params![(b * BITS_BLOCK_PASSAGES + 1) as i64, chunk])?;
        }
    }
    tx.commit()?;
    Ok(())
}

/// Reads a 2-D float16 `.npy` file: (raw values, rows, columns).
fn read_npy_f16(path: &Path) -> Result<(Vec<u16>, usize, usize)> {
    let bytes = std::fs::read(path).with_context(|| path.display().to_string())?;
    if &bytes[..6] != b"\x93NUMPY" {
        bail!("not an .npy file");
    }
    let (hlen, hstart) = if bytes[6] == 1 { (u16::from_le_bytes([bytes[8], bytes[9]]) as usize, 10) } else { (u32::from_le_bytes(bytes[8..12].try_into()?) as usize, 12) };
    let header = std::str::from_utf8(&bytes[hstart..hstart + hlen])?;
    if !header.contains("'<f2'") || header.contains("'fortran_order': True") {
        bail!("expected little-endian float16 in C order: {header}");
    }
    let shape = header.split("'shape': (").nth(1).and_then(|s| s.split(')').next()).unwrap_or("");
    let dims: Vec<usize> = shape.split(',').filter_map(|x| x.trim().parse().ok()).collect();
    let [rows, cols] = dims[..] else { bail!("expected two dimensions: {header}") };
    let data = bytes[hstart + hlen..].as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes(*c)).collect();
    Ok((data, rows, cols))
}

fn f16_to_f32(h: u16) -> f32 {
    let sign = ((h >> 15) as u32) << 31;
    let exp = ((h >> 10) & 0x1f) as u32;
    let frac = (h & 0x3ff) as u32;
    let bits = match exp {
        0 if frac == 0 => sign,
        0 => {
            // subnormal
            let mut e = 127 - 15 + 1;
            let mut f = frac;
            while f & 0x400 == 0 {
                f <<= 1;
                e -= 1;
            }
            sign | ((e as u32) << 23) | ((f & 0x3ff) << 13)
        }
        31 => sign | 0x7f80_0000 | (frac << 13),
        _ => sign | ((exp + 127 - 15) << 23) | (frac << 13),
    };
    f32::from_bits(bits)
}

fn read_aliases(path: &Path) -> Result<HashMap<String, Vec<String>>> {
    let mut m = HashMap::new();
    for line in std::fs::read_to_string(path).unwrap_or_default().lines() {
        let v: serde_json::Value = serde_json::from_str(line)?;
        let Some(c) = v["candidate"].as_str() else { continue };
        let names: Vec<String> = ["ko", "en"].iter().filter_map(|k| v[k].as_str().map(str::to_string)).filter(|s| !s.is_empty()).collect();
        m.insert(c.to_string(), names);
    }
    Ok(m)
}

/// Cards by project folder slug: (field, text without its references, bundle ids it rests on).
fn read_cards(path: &Path) -> Result<HashMap<String, Vec<CardField>>> {
    let mut m = HashMap::new();
    for line in std::fs::read_to_string(path).unwrap_or_default().lines() {
        let v: serde_json::Value = serde_json::from_str(line)?;
        let Some(slug) = v["slug"].as_str() else { continue };
        let mut fields = Vec::new();
        for f in v["card"].as_array().into_iter().flatten() {
            let (Some(k), Some(t)) = (f["칸"].as_str(), f["글"].as_str()) else { continue };
            let ids = f["doc_ids"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(str::to_string)).collect();
            if fields.iter().any(|(fk, _, _): &CardField| fk == k) {
                continue;
            }
            fields.push((k.to_string(), CARD_REF.replace_all(t, "").trim().to_string(), ids));
        }
        m.insert(slug.to_string(), fields);
    }
    Ok(m)
}

fn now_iso() -> String {
    // seconds since the epoch, written as UTC; enough for `meta.built_at`
    let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let days = (s / 86_400) as i64;
    let (y, mo, d) = civil(days);
    format!("{y:04}-{mo:02}-{d:02}T{:02}:{:02}:{:02}+00:00", s / 3600 % 24, s / 60 % 60, s % 60)
}

/// Days since 1970-01-01 to (year, month, day), Howard Hinnant's algorithm.
fn civil(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn half_floats() {
        assert_eq!(f16_to_f32(0x3c00), 1.0);
        assert_eq!(f16_to_f32(0xc000), -2.0);
        assert!((f16_to_f32(0x2e66) - 0.1).abs() < 1e-3);
    }

    #[test]
    fn civil_dates() {
        assert_eq!(civil(0), (1970, 1, 1));
        assert_eq!(civil(20_803), (2026, 12, 16));
    }

    #[test]
    fn version_skeleton_drops_numbers_and_marks() {
        assert_eq!(VERSION_NOISE.replace_all("견적서_v2_최종(1)", ""), "견적서");
    }
}
