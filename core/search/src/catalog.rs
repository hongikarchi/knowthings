//! Read-only projections of database.sql into the reader contract.

use anyhow::{Context, Result, bail, ensure};
use rusqlite::{Connection, OptionalExtension, Params, params};
use search::{question::nospace, reader::SearchResult};
use serde_json::{Value, json};

fn rows(db: &Connection, sql: &str, args: impl Params) -> Result<Vec<Value>> {
    let mut query = db.prepare_cached(sql)?;
    let values = query.query_map(args, |r| r.get::<_, String>(0))?;
    values.map(|s| Ok(serde_json::from_str(&s?)?)).collect()
}

fn one(db: &Connection, sql: &str, args: impl Params) -> Result<Value> {
    rows(db, sql, args)?.pop().context("not_found")
}

pub fn query(db: &Connection, version: &str, op: &str, input: &Value) -> Result<Value> {
    let id = |k: &str| input[k].as_i64().context("bad_input");
    match op {
        "get_document" => document(db, version, id("doc_id")?, input),
        "check_quote" => {
            let quote = input["quote"].as_str().filter(|s| !s.is_empty()).context("bad_input")?;
            let text = document_text(db, id("doc_id")?)?;
            // Include overlapping occurrences and matches that cross passage boundaries.
            let matches: Vec<_> = text
                .char_indices()
                .filter(|(i, _)| text[*i..].starts_with(quote))
                .map(|(i, _)| json!({"start_byte": i, "byte_length": quote.len()}))
                .collect();
            Ok(json!({"database_version": version, "found": !matches.is_empty(), "matches": matches}))
        }
        "list_projects" => projects(db, input["text"].as_str().unwrap_or_default()),
        "get_project" => project(db, id("project_id")?),
        "list_project_files" => files(db, version, id("project_id")?, input),
        "get_file" => {
            let file_id = if let Some(path) = input["path"].as_str() {
                let path = path.replace('\\', "/");
                let root = archive_root(db)?.replace('\\', "/");
                let prefix = format!("{}/", root.trim_end_matches('/'));
                let relative = if path.get(..prefix.len()).is_some_and(|s| s.eq_ignore_ascii_case(&prefix)) {
                    &path[prefix.len()..]
                } else {
                    &path
                };
                db.query_row("SELECT file_id FROM file WHERE path=?1", [relative], |r| r.get(0))
                    .optional()?
                    .context("not_found")?
            } else {
                id("file_id")?
            };
            one(db, &format!("{FILE} WHERE file_id=?1"), [file_id])
        }
        _ => bail!("bad_input"),
    }
}

fn archive_root(db: &Connection) -> Result<String> {
    Ok(db.query_row("SELECT value FROM meta WHERE key='archive_root'", [], |r| r.get(0))?)
}

pub fn reference(db: &Connection, doc_id: i64) -> Result<Value> {
    one(
        db,
        "SELECT json_object(
          'doc_id',d.doc_id,'file_id',d.file_id,'part',d.part,'path',f.path,'file_name',f.name,
          'date',d.date,'date_precision',d.date_precision,'kind',d.kind,
          'project',CASE WHEN p.project_id IS NOT NULL THEN json_object('project_id',p.project_id,'name',p.name) END)
        FROM document d JOIN file f USING(file_id) LEFT JOIN project p ON d.project_id=p.project_id
        WHERE d.doc_id=?1",
        [doc_id],
    )
}

fn copies(db: &Connection, doc_id: i64) -> Result<Value> {
    one(
        db,
        "SELECT json_group_array(path ORDER BY path) FROM (
          SELECT DISTINCT f.path FROM document d JOIN file f USING(file_id)
          JOIN document original ON d.copy_group=original.copy_group
          WHERE original.doc_id=?1 AND d.file_id<>original.file_id)",
        [doc_id],
    )
}

pub fn document_text(db: &Connection, doc_id: i64) -> Result<String> {
    db.query_row(
        "SELECT (SELECT coalesce(group_concat(p.text,'' ORDER BY start_byte),'')
         FROM passage_place JOIN passage p USING(passage_id) WHERE text_id=d.text_id)
         FROM document d WHERE d.doc_id=?1",
        [doc_id],
        |r| r.get(0),
    )
    .optional()?
    .context("not_found")
}

/// Where a document first holds a passage, in bytes of its text.
pub fn start_byte(db: &Connection, doc_id: i64, passage_id: i64) -> Result<usize> {
    Ok(db
        .prepare_cached(
            "SELECT min(start_byte) FROM passage_place
            WHERE passage_id=?2 AND text_id=(SELECT text_id FROM document WHERE doc_id=?1)",
        )?
        .query_row([doc_id, passage_id], |r| r.get(0))?)
}

fn document(db: &Connection, version: &str, doc_id: i64, input: &Value) -> Result<Value> {
    if let Some(v) = input.get("database_version") {
        ensure!(v == version, "not_found");
    }
    let mut doc = reference(db, doc_id)?;
    let mut details = one(
        db,
        "SELECT json_object('folder',folder,'pages',pages,'char_count',char_count,'byte_count',byte_count)
        FROM document JOIN file USING(file_id) JOIN document_text USING(text_id) WHERE doc_id=?1",
        [doc_id],
    )?;
    let root = archive_root(db)?.replace('/', "\\");
    let folder = details["folder"].as_str().context("folder")?.replace('/', "\\");
    let folder = if folder.is_empty() || root.is_empty() {
        root + &folder
    } else {
        format!("{}\\{folder}", root.trim_end_matches('\\'))
    };
    let versions = db
        .prepare_cached(
            "SELECT doc_id FROM document WHERE version_group=(
            SELECT version_group FROM document WHERE doc_id=?1) AND doc_id<>?1 ORDER BY date DESC,doc_id",
        )?
        .query_map([doc_id], |r| r.get(0))?
        .map(|id| reference(db, id?))
        .collect::<Result<Vec<_>>>()?;
    let start = input["start_byte"].as_u64().unwrap_or_default() as usize;
    let bytes = details["byte_count"].as_u64().context("byte_count")? as usize;
    let end = (input["end_byte"].as_u64().unwrap_or(bytes as u64) as usize).min(bytes);
    let text = if end == 0 { String::new() } else { document_text(db, doc_id)? };
    let text = text.get(start..end).context("bad_input")?;
    doc.as_object_mut().unwrap().append(details.as_object_mut().unwrap());
    doc["database_version"] = version.into();
    doc["folder"] = folder.into();
    doc["copies"] = copies(db, doc_id)?;
    doc["versions"] = Value::Array(versions);
    doc["start_byte"] = start.into();
    doc["end_byte"] = end.into();
    doc["more"] = false.into();
    doc["text"] = text.into();
    Ok(doc)
}

const PROJECTS: &str = "SELECT json_object(
    'project_id',project_id,'folder_name',folder_name,'name',name,'start_month',start_month,
    'period',period,'use',use,'size',size,'client_kind',client_kind,
    'aliases',(SELECT json_group_array(alias_written ORDER BY alias_written)
               FROM project_alias a WHERE a.project_id=p.project_id))
    FROM project p WHERE ?1 IS NULL OR project_id=?1 ORDER BY start_month DESC,project_id";

fn projects(db: &Connection, text: &str) -> Result<Value> {
    let mut projects = rows(db, PROJECTS, [Option::<i64>::None])?;
    let term = nospace(text);
    if !term.is_empty() {
        // Stable sort keeps the most recent project first within each match class.
        let mut matches: Vec<_> = projects
            .into_iter()
            .filter_map(|p| {
                let score = p["aliases"]
                    .as_array()?
                    .iter()
                    .chain([&p["name"], &p["folder_name"]])
                    .filter_map(|s| {
                        let name = nospace(s.as_str()?);
                        let at = name.find(&term)?;
                        Some((name != term, at != 0))
                    })
                    .min()?;
                Some((score, p))
            })
            .collect();
        matches.sort_by_key(|(score, _)| *score);
        projects = matches.into_iter().map(|(_, p)| p).collect();
    }
    Ok(json!({"projects": projects}))
}

fn cards(db: &Connection, project_id: i64) -> Result<Vec<Value>> {
    rows(
        db,
        "SELECT json_object('field',field,'text',text,'doc_ids',
        (SELECT json_group_array(doc_id ORDER BY doc_id) FROM card_source s WHERE s.card_id=c.card_id))
        FROM card c WHERE project_id=?1 ORDER BY card_id",
        [project_id],
    )
}

fn project(db: &Connection, project_id: i64) -> Result<Value> {
    let mut project = one(db, PROJECTS, [project_id])?;
    project["cards"] = Value::Array(cards(db, project_id)?);
    project["files"] = one(
        db,
        "SELECT json_object('files',count(*),'read',count(*) FILTER(WHERE state='read'),
        'not_read',(SELECT json_group_object(reason,n) FROM (
            SELECT reason,count(*) n FROM file WHERE project_id=?1 AND state='not_read' GROUP BY reason)))
        FROM file WHERE project_id=?1",
        [project_id],
    )?;
    Ok(project)
}

const FILE: &str = "SELECT json_object(
          'file_id',file_id,'path',path,'folder',folder,'name',f.name,'extension',extension,'size_bytes',size_bytes,
          'modified_at',modified_at,'state',state,'reason',reason,'date',date,'date_precision',date_precision,
          'project',CASE WHEN p.project_id IS NOT NULL THEN json_object('project_id',p.project_id,'name',p.name) END,
          'doc_ids',(SELECT json_group_array(doc_id ORDER BY doc_id) FROM document d WHERE d.file_id=f.file_id))
        FROM file f LEFT JOIN project p USING(project_id)";

fn files(db: &Connection, version: &str, project_id: i64, input: &Value) -> Result<Value> {
    let limit = input["limit"].as_i64().unwrap_or(100);
    ensure!((1..=200).contains(&limit), "bad_input");
    let prefix = format!("{version}:{project_id}:");
    let start = match input["cursor"].as_str() {
        Some(cursor) => cursor
            .strip_prefix(&prefix)
            .and_then(|s| s.parse::<i64>().ok())
            .context("bad_input")?,
        None => 0,
    };
    db.query_row("SELECT 1 FROM project WHERE project_id=?1", [project_id], |_| Ok(()))
        .optional()?
        .context("not_found")?;
    // Include one more row, so the next page can seek directly to it.
    let mut files = rows(
        db,
        &format!("{FILE} WHERE f.project_id=?1 AND file_id>=?2 ORDER BY file_id LIMIT ?3"),
        params![project_id, start, limit + 1],
    )?;
    let cursor = |f: &Value| format!("{prefix}{}", f["file_id"]);
    if let Some(given) = input.get("cursor") {
        ensure!(files.first().is_some_and(|f| cursor(f) == *given), "bad_input");
    }
    let next = files.get(limit as usize).map(cursor);
    files.truncate(limit as usize);
    Ok(json!({"files": files, "next_cursor": next}))
}

pub fn ranked(db: &Connection, version: &str, result: &SearchResult, read_up_to: &str) -> Result<Value> {
    let mut documents = Vec::new();
    for group in result.picked.chunk_by(|a, b| a.doc_id == b.doc_id) {
        let id = group[0].doc_id;
        let mut doc = reference(db, id)?;
        doc["rank"] = json!(documents.len() + 1);
        doc["copies"] = copies(db, id)?;
        // The AI reads trimmed text. The API gives the untrimmed ranges in the original.
        let passages = group
            .iter()
            .map(|p| {
                let text: String = db
                    .prepare_cached("SELECT text FROM passage WHERE passage_id=?1")?
                    .query_row([p.passage_id], |r| r.get(0))?;
                let start = start_byte(db, id, p.passage_id)?;
                Ok(json!({"start_byte": start, "byte_length": text.len(), "text": text}))
            })
            .collect::<Result<Vec<_>>>()?;
        doc["passages"] = Value::Array(passages);
        documents.push(doc);
    }
    let mut projects = Vec::new();
    let mut facts = Vec::new();
    if let Some((id, _)) = result.top_project.filter(|_| result.project_facts.is_some()) {
        projects.push(one(
            db,
            "SELECT json_object('project_id',project_id,'name',name) FROM project WHERE project_id=?1",
            [id],
        )?);
        facts = cards(db, id)?;
    }
    Ok(json!({
        "database_version": version, "read_up_to": read_up_to, "projects": projects,
        "documents": documents, "project_facts": facts, "weak_match": result.weak_match
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Result<Connection> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(include_str!("../../../contracts/database.sql"))?;
        db.execute_batch(
            r"INSERT INTO meta VALUES('archive_root','\\sample\archive');
          INSERT INTO project(project_id,folder_name,name,start_month) VALUES
            (1,'A','Blue Hall','2024-01'),(2,'B','Beta','2025-02');
          INSERT INTO project_alias VALUES('하늘','하 늘',1,'name');
          INSERT INTO file VALUES
            (11,1,'A/a.txt','A','a.txt','txt',9,'2025-02-01T00:00:00Z','read',NULL,NULL,NULL),
            (12,1,'A/b.txt','A','b.txt','txt',9,'2025-02-01T00:00:00Z','read',NULL,NULL,NULL),
            (13,1,'A/c.txt','A','c.txt','txt',0,'2025-02-01T00:00:00Z','not_read','empty',NULL,NULL);
          INSERT INTO document_text VALUES(1,3,9);
          INSERT INTO document VALUES
            (11,11,NULL,1,NULL,NULL,'txt',NULL,1,11,1),
            (12,12,NULL,1,NULL,NULL,'txt',NULL,1,11,1);
          INSERT INTO passage VALUES(1,'별'),(2,'별별');
          INSERT INTO passage_place VALUES(1,0,1),(1,3,2);
          INSERT INTO card VALUES(1,1,'모양','별');
          INSERT INTO card_source VALUES(1,11);",
        )?;
        Ok(db)
    }

    #[test]
    fn text_and_quotes_use_original_byte_ranges() -> Result<()> {
        let db = sample()?;
        let doc = query(&db, "v1", "get_document", &json!({"doc_id": 11, "start_byte": 3, "end_byte": 6}))?;
        assert_eq!(doc["text"], "별");
        assert_eq!(doc["project"]["name"], "Blue Hall");
        assert_eq!(doc["copies"], json!(["A/b.txt"]));
        assert_eq!(doc["versions"][0]["doc_id"], 12);
        assert_eq!(doc["folder"], r"\\sample\archive\A");
        assert_eq!(
            document(&db, "v1", 11, &json!({"end_byte": 2})).unwrap_err().to_string(),
            "bad_input"
        );
        assert_eq!(
            document(&db, "v1", 11, &json!({"database_version": "v2"})).unwrap_err().to_string(),
            "not_found"
        );
        let checked = query(&db, "v1", "check_quote", &json!({"doc_id": 11, "quote": "별별"}))?;
        assert_eq!(
            checked["matches"],
            json!([{"start_byte": 0, "byte_length": 6}, {"start_byte": 3, "byte_length": 6}])
        );
        Ok(())
    }

    #[test]
    fn projects_and_files_retain_their_sources() -> Result<()> {
        let db = sample()?;
        assert_eq!(projects(&db, "")?["projects"][0]["project_id"], 2);
        assert_eq!(projects(&db, "하늘")?["projects"][0]["project_id"], 1);
        let p = project(&db, 1)?;
        assert_eq!(p["files"], json!({"files": 3, "read": 2, "not_read": {"empty": 1}}));
        assert_eq!(p["cards"][0]["doc_ids"], json!([11]));
        let page = files(&db, "v1", 1, &json!({"limit": 2}))?;
        let path = json!({"path": r"\\sample\archive\A\a.txt"});
        assert_eq!(query(&db, "v1", "get_file", &path)?, page["files"][0]);
        assert_eq!(page["files"][0]["doc_ids"], json!([11]));
        let request = json!({"cursor": page["next_cursor"]});
        let last = files(&db, "v1", 1, &request)?;
        assert_eq!(last["files"][0]["reason"], "empty");
        assert!(last["next_cursor"].is_null());
        assert!(files(&db, "v2", 1, &request).is_err());
        assert!(files(&db, "v1", 2, &request).is_err());
        Ok(())
    }
}
