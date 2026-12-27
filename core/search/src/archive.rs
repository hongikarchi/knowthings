//! What the tools and screens ask of the packed parts, beside the search.

use std::path::Path;

use anyhow::{Context, Result, bail, ensure};
use common::layout::stable_id;
use parts::catalogue::{REASONS, Unread, read_unread};
use rayon::prelude::*;
use rusqlite::{Connection, OptionalExtension, Params, params};
use serde_json::{Value, json};

use crate::packed::Packed;
use crate::question::nospace;
use crate::reader::SearchResult;
use crate::store::Store;

/// The path of file `f` in folder `o`.
const PATH: &str = "ltrim(o.path || '/' || f.name, '/')";
const PROJECT: &str = "iif(p.project IS NULL, NULL, json_object('project_id', p.project_id, 'name', p.name))";
/// How many files of project `p` were read, and why the others were not.
const COUNTS: &str = "json_object(
    'files', (SELECT count(*) FROM file WHERE project = p.project) + (SELECT coalesce(sum(files), 0) FROM unread_count WHERE project = p.project),
    'read', (SELECT count(*) FROM file WHERE project = p.project),
    'not_read', (SELECT json_group_object(reason, files) FROM unread_count WHERE project = p.project))";

fn rows(db: &Connection, sql: &str, args: impl Params) -> Result<Vec<Value>> {
    let mut st = db.prepare_cached(sql)?;
    let rows = st.query_and_then(args, |r| Ok(serde_json::from_str(r.get_ref(0)?.as_str()?)?))?;
    rows.collect()
}

fn one(db: &Connection, sql: &str, args: impl Params) -> Result<Value> {
    rows(db, sql, args)?.pop().context("not_found")
}

/// Answers a request of `contracts/core.schema.json` that needs no search.
pub fn query(packed: &Packed, op: &str, input: &Value) -> Result<Value> {
    let id = |key: &str| input[key].as_i64().context("bad_input");
    match op {
        "get_document" => document(packed, id("doc_id")?, input),
        "check_quote" => {
            let quote = input["quote"].as_str().filter(|s| !s.is_empty()).context("bad_input")?;
            let text = packed.document_text(packed.document(id("doc_id")?)?)?;
            // Include overlapping occurrences and matches that cross passage boundaries.
            let matches: Vec<_> = text
                .char_indices()
                .filter(|(i, _)| text[*i..].starts_with(quote))
                .map(|(i, _)| json!({"start_byte": i, "byte_length": quote.len()}))
                .collect();
            Ok(json!({"database_version": packed.version(), "found": !matches.is_empty(), "matches": matches}))
        }
        "list_projects" => projects(packed, input["text"].as_str().unwrap_or_default()),
        "get_project" => project(packed, id("project_id")?),
        "list_project_files" => files(packed, input),
        "get_file" => match input["path"].as_str() {
            Some(path) => file_at(packed, path),
            None => file(packed, id("file_id")?),
        },
        "count_files" => archive(packed),
        _ => bail!("bad_input"),
    }
}

/// A document as answers, lists and citations name it.
pub fn reference(packed: &Packed, document: u32) -> Result<Value> {
    let sql = format!(
        "SELECT json_object('doc_id', coalesce(d.part_id, f.file_id), 'file_id', f.file_id, 'part', d.part, 'path', {PATH}, 'file_name', f.name,
           'date', f.date, 'date_precision', f.date_precision, 'kind', d.kind, 'project', {PROJECT})
         FROM document d JOIN file f USING (file) JOIN folder o USING (folder) LEFT JOIN project p USING (project) WHERE document = ?1"
    );
    packed.ask(|db| one(db, &sql, [document]))
}

/// The paths of the other files that hold the same text.
fn copies(packed: &Packed, document: u32) -> Result<Value> {
    let sql = format!(
        "WITH own AS (SELECT file, coalesce(copy_group, document) AS leader FROM document WHERE document = ?1)
         SELECT json_group_array(path ORDER BY path) FROM (
           SELECT DISTINCT {PATH} AS path FROM document d JOIN file f USING (file) JOIN folder o USING (folder)
           WHERE document IN (SELECT leader FROM own UNION ALL SELECT c.document FROM own JOIN document c ON c.copy_group = leader)
             AND file <> (SELECT file FROM own))"
    );
    packed.ask(|db| one(db, &sql, [document]))
}

fn document(packed: &Packed, doc_id: i64, input: &Value) -> Result<Value> {
    ensure!(input.get("database_version").is_none_or(|v| v == packed.version()), "not_found");
    let number = packed.document(doc_id)?;
    let (folder, pages, versions) = packed.ask(|db| {
        let own = "SELECT o.path, d.pages FROM document d JOIN file USING (file) JOIN folder o USING (folder) WHERE document = ?1";
        let (folder, pages): (String, Option<i64>) = db.prepare_cached(own)?.query_row([number], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let mut others = db.prepare_cached(
            "SELECT document FROM document d JOIN file f USING (file)
             WHERE version_group = (SELECT version_group FROM document WHERE document = ?1) AND document <> ?1
             ORDER BY date DESC, coalesce(part_id, file_id)",
        )?;
        let versions = others.query_map([number], |r| r.get(0))?.collect::<rusqlite::Result<Vec<u32>>>()?;
        Ok((folder.replace('/', "\\"), pages, versions))
    })?;
    let root = packed.head().archive_root.replace('/', "\\");
    let folder = if folder.is_empty() || root.is_empty() { root + &folder } else { format!("{}\\{folder}", root.trim_end_matches('\\')) };
    let text = packed.document_text(number)?;
    let start = input["start_byte"].as_u64().unwrap_or_default() as usize;
    let end = input["end_byte"].as_u64().map_or(text.len(), |n| text.len().min(n as usize));

    let mut doc = reference(packed, number)?;
    doc["database_version"] = packed.version().into();
    doc["folder"] = folder.into();
    doc["pages"] = pages.into();
    doc["char_count"] = text.chars().count().into();
    doc["byte_count"] = text.len().into();
    doc["copies"] = copies(packed, number)?;
    doc["versions"] = versions.into_iter().map(|v| reference(packed, v)).collect::<Result<_>>()?;
    doc["start_byte"] = start.into();
    doc["end_byte"] = end.into();
    doc["more"] = false.into();
    doc["text"] = text.get(start..end).context("bad_input")?.into();
    Ok(doc)
}

const PROJECTS: &str = "SELECT json_object('project_id', project_id, 'folder_name', folder_name, 'name', name, 'start_month', start_month,
      'period', period, 'use', use, 'size', size, 'client_kind', client_kind,
      'aliases', (SELECT json_group_array(alias_written ORDER BY alias_written) FROM project_alias a WHERE a.project = p.project))
    FROM project p WHERE ?1 IS NULL OR project_id = ?1 ORDER BY start_month DESC, project_id";

fn projects(packed: &Packed, text: &str) -> Result<Value> {
    let mut projects = packed.ask(|db| rows(db, PROJECTS, [None::<i64>]))?;
    let term = nospace(text);
    if !term.is_empty() {
        let score = |p: &Value| {
            let names = p["aliases"].as_array()?.iter().chain([&p["name"], &p["folder_name"]]);
            let score = |name: &Value| {
                let name = nospace(name.as_str()?);
                let at = name.find(&term)?;
                Some((name != term, at != 0))
            };
            names.filter_map(score).min()
        };
        // Stable sort keeps the most recent project first within each match class.
        let mut matches: Vec<_> = projects.into_iter().filter_map(|p| Some((score(&p)?, p))).collect();
        matches.sort_by_key(|(score, _)| *score);
        projects = matches.into_iter().map(|(_, p)| p).collect();
    }
    Ok(json!({"projects": projects}))
}

fn cards(db: &Connection, project_id: i64) -> Result<Vec<Value>> {
    rows(
        db,
        "SELECT json_object('field', field, 'text', text, 'doc_ids',
           (SELECT json_group_array(coalesce(part_id, file_id) ORDER BY coalesce(part_id, file_id))
            FROM card_source s JOIN document USING (document) JOIN file USING (file) WHERE s.project = c.project AND s.field = c.field))
         FROM card c JOIN project USING (project) WHERE project_id = ?1 ORDER BY card_id",
        [project_id],
    )
}

fn project(packed: &Packed, project_id: i64) -> Result<Value> {
    packed.ask(|db| {
        let mut project = one(db, PROJECTS, [project_id])?;
        project["cards"] = Value::Array(cards(db, project_id)?);
        project["files"] = one(db, &format!("SELECT {COUNTS} FROM project p WHERE project_id = ?1"), [project_id])?;
        Ok(project)
    })
}

/// A file that was read, but for its extension.
fn read_file(condition: &str) -> String {
    format!(
        "SELECT json_object('file_id', f.file_id, 'path', {PATH}, 'folder', o.path, 'name', f.name, 'size_bytes', size_bytes,
           'modified_at', strftime('%Y-%m-%dT%H:%M:%SZ', modified_at, 'unixepoch'), 'state', 'read', 'reason', NULL,
           'date', date, 'date_precision', date_precision, 'project', {PROJECT},
           'doc_ids', (SELECT json_group_array(coalesce(part_id, f.file_id) ORDER BY coalesce(part_id, f.file_id)) FROM document d WHERE d.file = f.file))
         FROM file f JOIN folder o USING (folder) LEFT JOIN project p USING (project) WHERE {condition}"
    )
}

fn with_extension(mut file: Value) -> Value {
    let extension = Path::new(file["name"].as_str().unwrap_or_default()).extension().unwrap_or_default();
    file["extension"] = extension.to_string_lossy().to_lowercase().into();
    file
}

/// A file that was not read, of a row of `unread`.
fn unread_file(db: &Connection, piece: i64, file: &Unread) -> Result<Value> {
    let (folder, name) = file.path.rsplit_once('/').unwrap_or(("", &file.path));
    let (date, precision) = file.date.as_ref().map(|d| d.split_at(10)).unzip();
    let sql = format!(
        "SELECT json_object('modified_at', strftime('%Y-%m-%dT%H:%M:%SZ', ?1, 'unixepoch'), 'project', {PROJECT})
         FROM unread LEFT JOIN project p USING (project) WHERE unread.rowid = ?2"
    );
    let mut out = one(db, &sql, [file.changed, piece])?;
    out["file_id"] = stable_id(&file.path).into();
    out["path"] = file.path.as_str().into();
    out["folder"] = folder.into();
    out["name"] = name.into();
    out["size_bytes"] = file.size.into();
    out["state"] = "not_read".into();
    out["reason"] = (*REASONS.get(file.reason as usize - 1).context("bad reason")?).into();
    out["date"] = date.into();
    out["date_precision"] = precision.into();
    out["doc_ids"] = json!([]);
    Ok(with_extension(out))
}

fn piece(db: &Connection, row: i64) -> Result<Vec<Unread>> {
    let mut st = db.prepare_cached("SELECT files FROM unread WHERE rowid = ?1")?;
    read_unread(&st.query_row([row], |r| r.get::<_, Vec<u8>>(0))?)
}

/// A page of the files of a project, or of those outside every project: first those that were read,
/// by their ids, then the others, by their paths.
fn files(packed: &Packed, input: &Value) -> Result<Value> {
    let limit = input["limit"].as_u64().unwrap_or(100) as usize;
    ensure!((1..=200).contains(&limit), "bad_input");
    packed.ask(|db| {
        let number = |sql: &str, key: &dyn rusqlite::ToSql| db.query_row(sql, [key], |r| r.get(0)).optional()?.context("not_found");
        let project: Option<i64> = match input["folder_name"].as_str() {
            Some("") => None,
            Some(name) => Some(number("SELECT project FROM project WHERE folder_name = ?1", &name)?),
            None => Some(number("SELECT project FROM project WHERE project_id = ?1", &input["project_id"].as_i64().context("bad_input")?)?),
        };
        // Where the page begins: 0 and the id of a file, or a row of `unread` and a place in it.
        let prefix = format!("{}:{}:", packed.version(), project.unwrap_or(0));
        let place = |cursor: &str| {
            let (row, at) = cursor.strip_prefix(&prefix)?.split_once('.')?;
            Some((row.parse().ok()?, at.parse().ok()?))
        };
        let begin: Option<(i64, i64)> = input["cursor"].as_str().map(|c| place(c).context("bad_input")).transpose()?;
        let (row, at) = begin.unwrap_or((0, 0));

        // One more file, so that the next page can begin there.
        let mut found: Vec<((i64, i64), Value)> = Vec::new();
        if row == 0 {
            let read = rows(db, &read_file("f.project IS ?1 AND f.file_id >= ?2 ORDER BY f.file_id LIMIT ?3"), params![project, at, limit + 1])?;
            found.extend(read.into_iter().map(|f| ((0, f["file_id"].as_i64().unwrap()), with_extension(f))));
        }
        let mut pieces = db.prepare_cached(
            "SELECT rowid FROM unread WHERE project IS ?1 AND first_path >= coalesce((SELECT first_path FROM unread WHERE rowid = ?2), '')
             ORDER BY first_path",
        )?;
        let mut pieces = pieces.query([project, Some(row)])?;
        while found.len() <= limit
            && let Some(next) = pieces.next()?
        {
            let next: i64 = next.get(0)?;
            let from = if next == row { at } else { 0 };
            for (i, file) in (0..).zip(piece(db, next)?).skip(from as usize).take(limit + 1 - found.len()) {
                found.push(((next, i), unread_file(db, next, &file)?));
            }
        }
        ensure!(begin.is_none_or(|begin| found.first().is_some_and(|f| f.0 == begin)), "bad_input");
        let next = found.get(limit).map(|((row, at), _)| format!("{prefix}{row}.{at}"));
        found.truncate(limit);
        Ok(json!({"files": found.into_iter().map(|f| f.1).collect::<Vec<_>>(), "next_cursor": next}))
    })
}

fn file(packed: &Packed, id: i64) -> Result<Value> {
    packed.ask(|db| {
        if let Some(file) = rows(db, &read_file("f.file_id = ?1"), [id])?.pop() {
            return Ok(with_extension(file));
        }
        // The id is made from the path, which alone is kept of a file that was not read.
        let mut st = db.prepare_cached("SELECT rowid, files FROM unread")?;
        let pieces = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<Vec<(i64, Vec<u8>)>>>()?;
        let search = |(row, files): &(i64, Vec<u8>)| -> Result<_> {
            Ok(read_unread(files)?.into_iter().find(|f| stable_id(&f.path) == id).map(|f| (*row, f)))
        };
        let (row, file) = pieces.par_iter().find_map_any(|p| search(p).transpose()).context("not_found")??;
        unread_file(db, row, &file)
    })
}

/// The file at a path as the archive names it, or as Windows does under the archive's root.
fn file_at(packed: &Packed, path: &str) -> Result<Value> {
    let path = path.replace('\\', "/");
    let root = packed.head().archive_root.replace('\\', "/");
    let prefix = format!("{}/", root.trim_end_matches('/'));
    let path = if path.get(..prefix.len()).is_some_and(|s| s.eq_ignore_ascii_case(&prefix)) { &path[prefix.len()..] } else { &path };
    let (folder, name) = path.rsplit_once('/').unwrap_or(("", path));
    packed.ask(|db| {
        if let Some(file) = rows(db, &read_file("o.path = ?1 AND f.name = ?2"), [folder, name])?.pop() {
            return Ok(with_extension(file));
        }
        // It can only be in the last row of a project that does not begin after it.
        let mut st = db.prepare_cached("SELECT rowid, max(first_path) FROM unread WHERE first_path <= ?1 GROUP BY project ORDER BY 2 DESC")?;
        let mut rows = st.query([path])?;
        while let Some(row) = rows.next()? {
            let row = row.get(0)?;
            let files = piece(db, row)?;
            if let Ok(at) = files.binary_search_by(|f| f.path.as_str().cmp(path)) {
                return unread_file(db, row, &files[at]);
            }
        }
        bail!("not_found")
    })
}

/// What the keeper shows of a version: how much of each project was read.
fn archive(packed: &Packed) -> Result<Value> {
    packed.ask(|db| {
        let mut projects = Vec::new();
        // Files outside every project come first, without a name.
        let read: i64 = db.query_row("SELECT count(*) FROM file WHERE project IS NULL", [], |r| r.get(0))?;
        let (mut files, mut reasons) = (read, json!({}));
        let mut st = db.prepare_cached("SELECT rowid FROM unread WHERE project IS NULL")?;
        for row in st.query_map([], |r| r.get(0))? {
            for file in piece(db, row?)? {
                let reason = &mut reasons[*REASONS.get(file.reason as usize - 1).context("bad reason")?];
                *reason = (reason.as_i64().unwrap_or(0) + 1).into();
                files += 1;
            }
        }
        if files > 0 {
            projects.push(json!({"project": null, "folder_name": "", "counts": {"files": files, "read": read, "not_read": reasons}}));
        }
        let sql = format!("SELECT json_object('project', {PROJECT}, 'folder_name', folder_name, 'counts', {COUNTS}) FROM project p ORDER BY folder_name");
        projects.extend(rows(db, &sql, [])?);
        let partial = format!("SELECT json_quote({PATH}) FROM partial_file JOIN file f USING (file) JOIN folder o USING (folder) ORDER BY {PATH}");
        let head = packed.head();
        Ok(json!({"database_version": packed.version(), "built_at": head.built_at, "read_up_to": head.read_up_to,
            "projects": projects, "partial": rows(db, &partial, [])?}))
    })
}

/// The documents and passages that a search picked, as the tools give them.
pub fn ranked(packed: &Packed, result: &SearchResult) -> Result<Value> {
    // The AI reads trimmed text. The API gives the untrimmed ranges in the original.
    let mut texts = packed.texts(&result.picked.iter().map(|p| p.passage).collect::<Vec<_>>())?.into_iter();
    let mut documents = Vec::new();
    let groups: Vec<_> = result.picked.chunk_by(|a, b| a.document == b.document).collect();
    let named = packed.each(&groups, |group| {
        let document = group[0].document;
        let rest = || rayon::join(|| copies(packed, document), || packed.starts(document));
        let (doc, (copies, starts)) = rayon::join(|| reference(packed, document), rest);
        Ok((doc?, copies?, starts?))
    })?;
    for (group, (mut doc, copies, starts)) in groups.into_iter().zip(named) {
        let passage = |(p, text): (&crate::reader::Picked, String)| json!({"start_byte": starts[p.position], "byte_length": text.len(), "text": text});
        doc["rank"] = (documents.len() + 1).into();
        doc["copies"] = copies;
        doc["passages"] = group.iter().zip(&mut texts).map(passage).collect();
        documents.push(doc);
    }
    let (mut projects, mut facts) = (Vec::new(), Vec::new());
    if let Some((id, _)) = result.top_project.filter(|_| result.project_facts.is_some()) {
        packed.ask(|db| {
            projects.push(one(db, &format!("SELECT {PROJECT} FROM project p WHERE project_id = ?1"), [id])?);
            facts = cards(db, id)?;
            Ok(())
        })?;
    }
    Ok(json!({"database_version": packed.version(), "read_up_to": packed.head().read_up_to, "projects": projects,
        "documents": documents, "project_facts": facts, "weak_match": result.weak_match}))
}
