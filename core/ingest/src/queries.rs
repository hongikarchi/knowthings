//! Read from one published snapshot. Loading the search model is only needed for candidates.

use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail, ensure};
use common::layout::stable_id;
use rusqlite::{Connection, OpenFlags, OptionalExtension, Params, params};
use search::reader::Reader;
use serde_json::{Value, json};

#[derive(Default)]
pub struct Queries {
    active: Option<Snapshot>,
}

struct Snapshot {
    path: PathBuf,
    db: Connection,
    reader: Option<Reader>,
}

impl Queries {
    pub fn query(&mut self, op: &str, input: &Value, db: Option<&Path>, build: &Path, update: Value) -> Result<Value> {
        validate(op, input)?;
        let Some(path) = db else {
            self.active = None;
            ensure!(op == "get_archive", "no_database");
            return Ok(
                json!({"database_version":null, "built_at":null, "read_up_to":null, "projects":[], "update":update}),
            );
        };
        if self.active.as_ref().is_none_or(|s| s.path != path) {
            self.active = Some(Snapshot {
                path: path.to_owned(),
                db: Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?,
                reader: None,
            });
        }
        let snapshot = self.active.as_mut().unwrap();
        let version = path.file_name().and_then(|s| s.to_str()).context("no_database")?;
        match op {
            "get_archive" => archive(&snapshot.db, version, update),
            "list_project_files" => files(&snapshot.db, version, input),
            "get_document" => document(&snapshot.db, version, input),
            "list_candidates" => snapshot.candidates(
                version,
                build,
                input.get("standalone").unwrap_or(&input["question"]).as_str().unwrap(),
            ),
            _ => bail!("bad_input"),
        }
    }
}

fn validate(op: &str, v: &Value) -> Result<()> {
    let obj = v.as_object().context("bad_input")?;
    let fields: &[&str] = match op {
        "get_archive" => &[],
        "list_project_files" => {
            ensure!(
                v["folder_name"].is_string() && v.get("limit").is_none_or(|n| matches!(n.as_u64(), Some(1..=200))),
                "bad_input"
            );
            &["folder_name", "limit", "cursor"]
        }
        "get_document" => {
            ensure!(matches!(v["doc_id"].as_u64(), Some(1..=9_007_199_254_740_991)), "bad_input");
            ensure!(v.get("database_version").is_none_or(|x| x.as_str().is_some_and(|s| !s.is_empty())), "bad_input");
            ensure!(["start_byte", "end_byte"].iter().all(|k| v.get(k).is_none_or(Value::is_u64)), "bad_input");
            &["doc_id", "database_version", "start_byte", "end_byte"]
        }
        "list_candidates" => {
            ensure!(
                ["question_id", "conversation_id", "database_version", "asked_at", "person", "question"]
                    .iter()
                    .all(|k| v[k].is_string())
                    && matches!(
                        v["status"].as_str(),
                        Some("answered" | "not_in_passages" | "no_match" | "ai_late" | "ai_failed")
                    )
                    && v["sentences"].is_array()
                    && v["sources"].as_array().is_some_and(|s| s.len() <= 10)
                    && v.get("rating").is_some_and(|x| x.is_null() || x == "bad" || x == "good")
                    && v.get("resolution").is_some_and(|x| x.is_null() || x.is_object()),
                "bad_input"
            );
            &[
                "question_id",
                "conversation_id",
                "database_version",
                "asked_at",
                "person",
                "question",
                "status",
                "sentences",
                "sources",
                "rating",
                "resolution",
                "standalone",
            ]
        }
        _ => bail!("bad_input"),
    };
    ensure!(obj.keys().all(|k| fields.contains(&k.as_str())), "bad_input");
    for k in ["cursor", "standalone"] {
        ensure!(v.get(k).is_none_or(|x| x.as_str().is_some_and(|s| !s.is_empty())), "bad_input");
    }
    Ok(())
}

fn rows(db: &Connection, sql: &str, args: impl Params) -> Result<Vec<Value>> {
    let mut st = db.prepare_cached(sql)?;
    let mut rows = st.query(args)?;
    let mut values = Vec::new();
    while let Some(row) = rows.next()? {
        values.push(serde_json::from_str(row.get_ref(0)?.as_str()?)?);
    }
    Ok(values)
}

fn archive(db: &Connection, version: &str, update: Value) -> Result<Value> {
    // One scan including unassigned files, plus projects with no files.
    let projects = rows(
        db,
        "
        WITH counts AS (SELECT project_id,reason,count(*) n FROM file GROUP BY project_id,reason)
        SELECT json_object(
            'project',CASE WHEN p.project_id IS NOT NULL THEN json_object('project_id',p.project_id,'name',p.name) END,
            'folder_name',coalesce(p.folder_name,''),
            'counts',json_object('files',sum(coalesce(n,0)),
                'read',coalesce(sum(n) FILTER (WHERE reason IS NULL),0),
                'not_read',json_group_object(reason,n) FILTER (WHERE reason IS NOT NULL)))
        FROM project p FULL JOIN counts c ON p.project_id=c.project_id
        GROUP BY p.project_id ORDER BY p.folder_name",
        [],
    )?;
    let meta = |k: &str| db.query_row("SELECT value FROM meta WHERE key=?1", [k], |r| r.get::<_, String>(0));
    let partial = if db.table_exists(None, "partial_file")? {
        rows(db, "SELECT json_quote(path) FROM partial_file JOIN file USING(file_id) ORDER BY path", [])?
    } else {
        vec![]
    };
    Ok(json!({"database_version":version, "built_at":meta("built_at")?, "read_up_to":meta("read_up_to")?,
        "projects":projects, "partial":partial, "update":update}))
}

fn files(db: &Connection, version: &str, input: &Value) -> Result<Value> {
    let folder = input["folder_name"].as_str().unwrap();
    let limit = input["limit"].as_u64().unwrap_or(100) as usize;
    let cursor = |id: i64| format!("{id}.{}", stable_id(&format!("{version}\0{folder}\0{id}")));
    let after = match input["cursor"].as_str() {
        None => 0,
        Some(s) => {
            let id = s.split_once('.').and_then(|(n, _)| n.parse::<i64>().ok()).context("bad_input")?;
            ensure!(id > 0 && s == cursor(id), "bad_input");
            id
        }
    };
    let project: Option<i64> = if folder.is_empty() {
        None
    } else {
        Some(
            db.query_row("SELECT project_id FROM project WHERE folder_name=?1", [folder], |r| r.get(0))
                .optional()?
                .context("not_found")?,
        )
    };
    let mut files = rows(db, "
        SELECT json_object('file_id',f.file_id,'path',path,'name',f.name,'folder',folder,'extension',extension,
            'project',CASE WHEN p.project_id IS NOT NULL THEN json_object('project_id',p.project_id,'name',p.name) END,
            'size_bytes',size_bytes,'modified_at',modified_at,'state',state,'reason',reason,'date',date,
            'date_precision',date_precision,'doc_ids',(SELECT json_group_array(doc_id) FROM document d WHERE d.file_id=f.file_id))
        FROM file f LEFT JOIN project p USING(project_id)
        WHERE f.project_id IS ?1 AND f.file_id>?2 ORDER BY f.file_id LIMIT ?3", params![project, after, limit + 1])?;
    let next = (files.len() > limit).then(|| cursor(files[limit - 1]["file_id"].as_i64().unwrap()));
    files.truncate(limit);
    Ok(json!({"files":files, "next_cursor":next}))
}

const REFS: &str = "
    SELECT json_object('doc_id',d.doc_id,'file_id',d.file_id,'part',d.part,
        'project',CASE WHEN p.project_id IS NOT NULL THEN json_object('project_id',p.project_id,'name',p.name) END,
        'path',f.path,'file_name',f.name,'date',d.date,'date_precision',d.date_precision,'kind',d.kind)
    FROM document d JOIN file f USING(file_id) LEFT JOIN project p ON p.project_id=d.project_id";

fn reference(db: &Connection, id: i64) -> Result<Value> {
    let mut doc = rows(db, &format!("{REFS} WHERE d.doc_id=?1"), [id])?.pop().context("not_found")?;
    doc["copies"] = Value::Array(rows(
        db,
        "
        SELECT DISTINCT json_quote(path) FROM document d JOIN file USING(file_id)
        JOIN document original ON original.copy_group=d.copy_group
        WHERE original.doc_id=?1 AND original.file_id!=d.file_id ORDER BY path",
        [id],
    )?);
    Ok(doc)
}

fn document(db: &Connection, version: &str, input: &Value) -> Result<Value> {
    ensure!(input.get("database_version").is_none_or(|v| v == version), "not_found");
    let id = input["doc_id"].as_i64().unwrap();
    let mut doc = reference(db, id)?;
    let (folder, pages, chars, bytes, group) = db.query_row(
        "SELECT folder, pages, char_count, byte_count, version_group FROM document JOIN file USING(file_id) WHERE doc_id=?1",
        [id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<i64>>(1)?, r.get::<_, i64>(2)?, r.get::<_, usize>(3)?, r.get::<_, Option<i64>>(4)?)))?;
    let root: String = db.query_row("SELECT value FROM meta WHERE key='archive_root'", [], |r| r.get(0))?;
    let folder =
        if folder.is_empty() { root } else { Path::new(&root).join(folder).to_string_lossy().replace('/', "\\") };
    let start = input["start_byte"].as_u64().unwrap_or(0) as usize;
    let end = input["end_byte"].as_u64().map_or(bytes, |n| n as usize);
    ensure!(start <= end && end <= bytes, "bad_input");
    let mut text = String::new();
    let mut st = db.prepare(
        "SELECT start_byte, text FROM passage JOIN passage_text USING(passage_id)
        WHERE doc_id=?1 AND start_byte<=?2 AND start_byte+byte_length>?3 ORDER BY start_byte",
    )?;
    let mut parts = st.query(params![id, end, start])?;
    while let Some(row) = parts.next()? {
        let offset: usize = row.get(0)?;
        let part = row.get_ref(1)?.as_str()?;
        text.push_str(part.get(start.saturating_sub(offset)..(end - offset).min(part.len())).context("bad_input")?);
    }
    let versions = rows(
        db,
        &format!("{REFS} WHERE d.version_group=?1 AND d.doc_id!=?2 ORDER BY d.date DESC, d.doc_id"),
        params![group, id],
    )?;
    doc["database_version"] = json!(version);
    doc["folder"] = json!(folder);
    doc["pages"] = json!(pages);
    doc["char_count"] = json!(chars);
    doc["byte_count"] = json!(bytes);
    doc["versions"] = Value::Array(versions);
    doc["start_byte"] = json!(start);
    doc["end_byte"] = json!(end);
    doc["more"] = json!(false);
    doc["text"] = Value::String(text);
    Ok(doc)
}

impl Snapshot {
    fn candidates(&mut self, version: &str, build: &Path, question: &str) -> Result<Value> {
        let db = &self.db;
        let date: String = db.query_row("SELECT value FROM meta WHERE key='read_up_to'", [], |r| r.get(0))?;
        let mut output = json!({"database_version":version, "read_up_to":date, "projects":[], "project_facts":[], "documents":[], "weak_match":true});
        if self.reader.is_none() {
            if !db.query_row("SELECT EXISTS(SELECT 1 FROM passage)", [], |r| r.get::<_, bool>(0))? {
                return Ok(output);
            }
            self.reader = Some(Reader::open(
                &self.path,
                &build.join("kiwi"),
                &build.join("model/bge-m3-int8.onnx"),
                &build.join("model/tokenizer.json"),
                Default::default(),
            )?);
        }
        let year = db.query_row("SELECT CAST(strftime('%Y', 'now', 'localtime') AS INTEGER)", [], |r| r.get(0))?;
        let found = self.reader.as_mut().unwrap().search(question, year)?;
        output["weak_match"] = json!(found.word_list.is_empty() && found.meaning_list.is_empty());
        if let Some((id, _)) = found.top_project.filter(|_| found.project_facts.is_some()) {
            output["projects"] = Value::Array(rows(
                db,
                "SELECT json_object('project_id', project_id, 'name', name) FROM project WHERE project_id=?1",
                [id],
            )?);
            output["project_facts"] = Value::Array(rows(
                db,
                "
                SELECT json_object('field',field,'text',text,'doc_ids',
                    (SELECT json_group_array(doc_id) FROM card_source s WHERE s.card_id=c.card_id))
                FROM card c WHERE project_id=?1 ORDER BY card_id",
                [id],
            )?);
        }
        let mut documents = Vec::new();
        for (rank, group) in found.picked.chunk_by(|a, b| a.doc_id == b.doc_id).enumerate() {
            let mut doc = reference(db, group[0].doc_id)?;
            doc["rank"] = json!(rank + 1);
            let mut passages = Vec::new();
            for p in group {
                passages.extend(rows(
                    db,
                    "
                    SELECT json_object('start_byte',start_byte,'byte_length',byte_length,'text',text)
                    FROM passage JOIN passage_text USING(passage_id) WHERE passage_id=?1",
                    [p.passage_id],
                )?);
            }
            doc["passages"] = Value::Array(passages);
            documents.push(doc);
        }
        output["documents"] = Value::Array(documents);
        Ok(output)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_pages_counts_and_byte_ranges() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("v1.sqlite");
        let mut queries = Queries::default();
        let empty = queries.query("get_archive", &json!({}), None, dir.path(), Value::Null)?;
        assert!(empty["database_version"].is_null());
        let db = Connection::open(&path)?;
        db.execute_batch(common::layout::DATABASE_SQL)?;
        db.execute_batch("
            INSERT INTO meta VALUES ('built_at','2026-07-01T00:00:00Z'),('read_up_to','2026-07-01'),('archive_root','C:\\sample');
            INSERT INTO project(project_id,folder_name,name) VALUES(1,'example','Example'),(2,'unused','Unused');
            INSERT INTO file VALUES
                (1,1,'example/a.txt','example','a.txt','txt',7,'2026-01-01T01:00:00Z','read',null,null,null),
                (2,1,'example/b.txt','example','b.txt','txt',0,'2026-01-01T01:00:00Z','not_read','empty',null,null),
                (3,null,'c.txt','','c.txt','txt',7,'2026-01-01T01:00:00Z','read',null,null,null);
            INSERT INTO document VALUES
                (1,1,null,1,null,null,'txt',null,3,7,1,null),
                (3,3,null,null,null,null,'txt',null,3,7,1,null);
            INSERT INTO passage VALUES(1,1,1,null,0,3),(2,1,1,null,3,4),(3,3,null,null,0,7);
            INSERT INTO passage_text VALUES(1,'가'),(2,'나.'),(3,'가나.');
        ")?;
        drop(db);
        let mut query = |op: &str, input: Value| queries.query(op, &input, Some(&path), dir.path(), Value::Null);
        let archive = query("get_archive", json!({}))?;
        let projects = &archive["projects"];
        assert!(projects[0]["project"].is_null());
        assert_eq!(projects[1]["counts"], json!({"files":2, "read":1, "not_read":{"empty":1}}));
        assert_eq!(projects[2]["counts"]["files"], 0);
        let mut page = json!({"folder_name":"example", "limit":1});
        let first = query("list_project_files", page.clone())?;
        assert_eq!(first["files"][0]["doc_ids"], json!([1]));
        page["cursor"] = first["next_cursor"].clone();
        let last = query("list_project_files", page.clone())?;
        assert_eq!(last["files"][0]["reason"], "empty");
        assert!(last["next_cursor"].is_null());
        page["folder_name"] = json!("");
        assert_eq!(query("list_project_files", page.clone()).unwrap_err().to_string(), "bad_input");
        let doc = query("get_document", json!({"doc_id":1, "end_byte":6}))?;
        assert_eq!(doc["text"], "가나");
        assert_eq!(doc["copies"], json!(["c.txt"]));
        assert_eq!(query("get_document", json!({"doc_id":1, "start_byte":1})).unwrap_err().to_string(), "bad_input");
        assert_eq!(
            query("get_document", json!({"doc_id":1, "database_version":"v0"})).unwrap_err().to_string(),
            "not_found"
        );
        page["folder_name"] = json!("example");
        let next = dir.path().join("v2.sqlite");
        std::fs::copy(path, &next)?;
        let stale = queries.query("list_project_files", &page, Some(&next), dir.path(), Value::Null);
        assert_eq!(stale.unwrap_err().to_string(), "bad_input");
        Ok(())
    }
}
