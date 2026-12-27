//! The part `catalogue`: brings the SQLite file of `contracts/catalogue.sql` in line with the
//! working database, and changes as few of its pages as it can, because each changed page travels.

use std::collections::HashMap;
use std::path::Path;

use anyhow::{Context, Result, ensure};
use rayon::prelude::*;
use rusqlite::{Connection, params};

use crate::CATALOGUE_SQL;
use crate::bytes::{Reader, put, put_signed};
use crate::folder::unpack;

/// The most bytes of paths in a row of `unread`.
const PIECE: usize = 262_144;
/// Reasons in the order of their numbers, from 1.
pub const REASONS: [&str; 8] = ["model", "photograph", "render", "duplicate", "too_large", "error", "no_reader", "empty"];

/// `w` is the working database, `number` holds the live documents. Rows that are gone leave, rows
/// that differ change in place, new ones follow at the end.
const TABLES: &str = "
DELETE FROM project WHERE project_id NOT IN (SELECT project_id FROM w.project);
INSERT INTO project (project_id, folder_name, name, start_month, period, use, size, client_kind)
SELECT project_id, folder_name, name, start_month, period, use, size, client_kind FROM w.project WHERE true ORDER BY project_id
ON CONFLICT (project_id) DO UPDATE SET folder_name = excluded.folder_name, name = excluded.name,
  start_month = excluded.start_month, period = excluded.period, use = excluded.use, size = excluded.size, client_kind = excluded.client_kind
WHERE (folder_name, name, start_month, period, use, size, client_kind) IS NOT (excluded.folder_name, excluded.name,
  excluded.start_month, excluded.period, excluded.use, excluded.size, excluded.client_kind);

CREATE TEMP VIEW wanted_alias AS
  SELECT project, alias_written, source FROM w.project_alias JOIN main.project USING (project_id);
DELETE FROM project_alias WHERE (project, alias_written, source) NOT IN (SELECT project, alias_written, source FROM wanted_alias);
INSERT OR IGNORE INTO project_alias SELECT project, alias_written, source FROM wanted_alias;

DELETE FROM card WHERE (project, field) NOT IN (SELECT project, field FROM w.card JOIN main.project USING (project_id));
INSERT INTO card (project, field, card_id, text)
SELECT project, field, card_id, text FROM w.card JOIN main.project USING (project_id) WHERE true
ON CONFLICT (project, field) DO UPDATE SET card_id = excluded.card_id, text = excluded.text
WHERE (card_id, text) IS NOT (excluded.card_id, excluded.text);

CREATE TEMP VIEW wanted_source AS
  SELECT project, field, document FROM w.card_source JOIN w.card USING (card_id) JOIN main.project USING (project_id) JOIN number USING (doc_id);
DELETE FROM card_source WHERE (project, field, document) NOT IN (SELECT project, field, document FROM wanted_source);
INSERT OR IGNORE INTO card_source SELECT project, field, document FROM wanted_source;

DELETE FROM folder WHERE path NOT IN (SELECT folder FROM w.file WHERE state = 'read');
INSERT INTO folder (path) SELECT DISTINCT folder FROM w.file WHERE state = 'read' ORDER BY folder ON CONFLICT DO NOTHING;

DELETE FROM file WHERE file_id NOT IN (SELECT file_id FROM w.file WHERE state = 'read');
INSERT INTO file (file_id, project, folder, name, size_bytes, modified_at, date, date_precision)
SELECT f.file_id, p.project, o.folder, f.name, f.size_bytes, unixepoch(f.modified_at), f.date, f.date_precision
FROM w.file f JOIN main.folder o ON o.path = f.folder LEFT JOIN main.project p USING (project_id)
WHERE f.state = 'read' ORDER BY f.path
ON CONFLICT (file_id) DO UPDATE SET project = excluded.project, folder = excluded.folder, name = excluded.name,
  size_bytes = excluded.size_bytes, modified_at = excluded.modified_at, date = excluded.date, date_precision = excluded.date_precision
WHERE (project, folder, name, size_bytes, modified_at, date, date_precision) IS NOT (excluded.project, excluded.folder,
  excluded.name, excluded.size_bytes, excluded.modified_at, excluded.date, excluded.date_precision);

DELETE FROM partial_file WHERE file NOT IN (SELECT file FROM w.partial_file JOIN main.file USING (file_id));
INSERT OR IGNORE INTO partial_file SELECT file FROM w.partial_file JOIN main.file USING (file_id);

DELETE FROM document WHERE document NOT IN (SELECT document FROM number);
INSERT INTO document (document, file, part, part_id, kind, pages, copy_group, version_group)
SELECT n.document, f.file, d.part, iif(d.part IS NULL, NULL, d.doc_id), d.kind, d.pages,
  (SELECT document FROM number WHERE doc_id = d.copy_group AND doc_id <> d.doc_id), (SELECT document FROM number WHERE doc_id = d.version_group)
FROM number n JOIN w.document d USING (doc_id) JOIN main.file f USING (file_id) WHERE true ORDER BY n.document
ON CONFLICT (document) DO UPDATE SET file = excluded.file, part = excluded.part, part_id = excluded.part_id,
  kind = excluded.kind, pages = excluded.pages, copy_group = excluded.copy_group, version_group = excluded.version_group
WHERE (file, part, part_id, kind, pages, copy_group, version_group) IS NOT (excluded.file, excluded.part, excluded.part_id,
  excluded.kind, excluded.pages, excluded.copy_group, excluded.version_group);

CREATE TEMP TABLE wanted_count AS
  SELECT project, reason, count(*) AS files FROM w.file JOIN main.project USING (project_id) WHERE state = 'not_read' GROUP BY 1, 2;
DELETE FROM unread_count WHERE (project, reason) NOT IN (SELECT project, reason FROM wanted_count);
INSERT INTO unread_count SELECT project, reason, files FROM wanted_count WHERE true
ON CONFLICT (project, reason) DO UPDATE SET files = excluded.files WHERE files IS NOT excluded.files;
";

/// What the reader's program rests on: how many rows of the working database break it.
const CHECKS: [(&str, &str); 5] = [
    (
        "documents whose project or date is not that of their file",
        "SELECT count(*) FROM w.document d JOIN w.file f USING (file_id)
         WHERE (d.project_id, d.date, d.date_precision) IS NOT (f.project_id, f.date, f.date_precision)",
    ),
    (
        "documents whose copy or version group no document leads",
        "SELECT count(*) FROM w.document WHERE copy_group NOT IN (SELECT doc_id FROM number)
         OR version_group IS NOT NULL AND version_group NOT IN (SELECT doc_id FROM number)",
    ),
    ("files whose time of change cannot be read", "SELECT count(*) FROM w.file WHERE state = 'read' AND unixepoch(modified_at) IS NULL"),
    ("rows that do not refer to one another", "SELECT count(*) FROM pragma_foreign_key_check"),
    (
        "documents that are missing",
        "SELECT abs((SELECT count(*) FROM w.document) - (SELECT count(*) FROM main.document))
         + abs((SELECT count(*) FROM w.file WHERE state = 'read') - (SELECT count(*) FROM main.file))",
    ),
];

/// `file` is a catalogue of an earlier version, or empty. `live` gives the ids of the live
/// documents and their numbers. Returns the number of each project by its id.
pub fn sync(file: &Path, working: &Path, live: &[(i64, u32)]) -> Result<HashMap<i64, u32>> {
    let anew = file.metadata()?.len() == 0;
    let mut db = Connection::open(file)?;
    db.execute_batch("PRAGMA foreign_keys = OFF; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -400000;")?;
    if anew {
        db.execute_batch(CATALOGUE_SQL)?;
    }
    db.execute_batch("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;")?;
    let escaped = working.to_string_lossy().replace('\\', "/").replace('%', "%25").replace('?', "%3f").replace('#', "%23");
    db.execute("ATTACH ?1 AS w", [format!("file:///{escaped}?mode=ro")])?;
    db.execute_batch("CREATE TEMP TABLE number (doc_id INTEGER PRIMARY KEY, document INTEGER NOT NULL UNIQUE)")?;
    db.execute("INSERT INTO number SELECT value ->> 0, value ->> 1 FROM json_each(?1)", [serde_json::to_string(live)?])?;
    let tx = db.transaction()?;
    tx.execute_batch(TABLES)?;
    unread(&tx)?;
    for (what, sql) in CHECKS {
        let wrong: i64 = tx.query_row(sql, [], |r| r.get(0))?;
        ensure!(wrong == 0, "{wrong} {what}");
    }
    let projects = tx
        .prepare("SELECT project_id, project FROM main.project")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    tx.commit()?;
    if anew {
        db.execute_batch("DETACH w; VACUUM;")?;
    }
    db.close().map_err(|(_, e)| e)?;
    Ok(projects)
}

/// A file that was not read.
#[derive(Debug, PartialEq)]
pub struct Unread {
    pub path: String,
    /// Its place in `REASONS`, from 1.
    pub reason: u8,
    pub size: i64,
    /// Seconds since 1970.
    pub changed: i64,
    /// The day, followed by how much of it is known.
    pub date: Option<String>,
}

type Piece = (String, Option<i64>, Vec<u8>);

/// The files that were not read, in pieces by project and path. A piece begins where one began
/// before, so that a change in one leaves the others as they are.
fn unread(db: &Connection) -> Result<()> {
    let mut starts = db.prepare("SELECT first_path FROM main.unread WHERE project IS ?1 ORDER BY first_path")?;
    let mut files = db.prepare(&format!(
        "SELECT path, {}, size_bytes, unixepoch(modified_at), date || date_precision FROM w.file
         WHERE state = 'not_read' AND project_id IS ?1 ORDER BY path",
        REASONS.iter().enumerate().fold("CASE reason".to_string(), |s, (i, r)| format!("{s} WHEN '{r}' THEN {}", i + 1)) + " END"
    ))?;
    let mut projects: Vec<(Option<i64>, Option<i64>)> =
        db.prepare("SELECT project_id, project FROM main.project ORDER BY project")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
    projects.push((None, None));
    let mut pieces: Vec<Piece> = Vec::new();
    for (project_id, project) in projects {
        let starts: Vec<String> = starts.query_map([project], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        let files: Vec<Unread> = files
            .query_map([project_id], |r| Ok(Unread { path: r.get(0)?, reason: r.get(1)?, size: r.get(2)?, changed: r.get(3)?, date: r.get(4)? }))?
            .collect::<rusqlite::Result<_>>()?;
        let (mut cuts, mut starts, mut bytes) = (Vec::new(), starts.iter().peekable(), 0);
        for (i, file) in files.iter().enumerate() {
            let mut begins = i == 0 || bytes + file.path.len() > PIECE;
            while starts.next_if(|s| **s <= file.path).is_some() {
                begins = true;
            }
            if begins {
                cuts.push(i);
                bytes = 0;
            }
            bytes += file.path.len();
        }
        let ends = cuts.iter().skip(1).copied().chain([files.len()]);
        let ranges: Vec<_> = cuts.iter().zip(ends).map(|(a, b)| *a..b).collect();
        let packed = ranges.into_par_iter().map(|r| Ok((files[r.start].path.clone(), project, zstd::bulk::compress(&pack(&files[r]), 19)?)));
        pieces.extend(packed.collect::<Result<Vec<_>>>()?);
    }
    db.execute_batch("CREATE TEMP TABLE wanted_unread (first_path TEXT PRIMARY KEY)")?;
    let mut wanted = db.prepare("INSERT INTO wanted_unread VALUES (?1)")?;
    pieces.iter().try_for_each(|p| wanted.execute([&p.0]).map(|_| ()))?;
    db.execute("DELETE FROM main.unread WHERE first_path NOT IN (SELECT first_path FROM wanted_unread)", [])?;
    let mut insert = db.prepare(
        "INSERT INTO main.unread (first_path, project, files) VALUES (?1, ?2, ?3)
         ON CONFLICT (first_path) DO UPDATE SET project = excluded.project, files = excluded.files
         WHERE (project, files) IS NOT (excluded.project, excluded.files)",
    )?;
    for (first_path, project, files) in pieces {
        insert.execute(params![first_path, project, files])?;
    }
    Ok(())
}

fn pack(files: &[Unread]) -> Vec<u8> {
    let mut out = Vec::new();
    put(&mut out, files.len() as u64);
    let mut last: &[u8] = b"";
    for file in files {
        let path = file.path.as_bytes();
        let shared = last.iter().zip(path).take_while(|(a, b)| a == b).count();
        put(&mut out, shared as u64);
        put(&mut out, (path.len() - shared) as u64);
        out.extend(&path[shared..]);
        last = path;
    }
    out.extend(files.iter().map(|f| f.reason | (f.date.is_some() as u8) << 4));
    files.iter().for_each(|f| put(&mut out, f.size as u64));
    files.iter().for_each(|f| put_signed(&mut out, f.changed));
    for date in files.iter().filter_map(|f| f.date.as_ref()) {
        put(&mut out, date.len() as u64);
        out.extend(date.as_bytes());
    }
    out
}

/// The files of a row of `unread`.
pub fn read_unread(files: &[u8]) -> Result<Vec<Unread>> {
    let bytes = unpack(files)?;
    let mut r = Reader(&bytes);
    let mut out = Vec::new();
    for _ in 0..r.number()? {
        let (shared, rest) = (r.number()? as usize, r.number()? as usize);
        let last = out.last().map_or("", |f: &Unread| &f.path);
        let path = [last.as_bytes().get(..shared).context("bad path")?, r.take(rest)?].concat();
        out.push(Unread { path: String::from_utf8(path)?, reason: 0, size: 0, changed: 0, date: None });
    }
    let reasons = r.take(out.len())?;
    out.iter_mut().zip(reasons).for_each(|(f, reason)| f.reason = reason & 15);
    out.iter_mut().try_for_each(|f| r.number().map(|n| f.size = n as i64))?;
    out.iter_mut().try_for_each(|f| r.signed().map(|n| f.changed = n))?;
    for (f, _) in out.iter_mut().zip(reasons).filter(|(_, reason)| **reason & 16 > 0) {
        let length = r.number()? as usize;
        f.date = Some(String::from_utf8(r.take(length)?.to_vec())?);
    }
    Ok(out)
}
