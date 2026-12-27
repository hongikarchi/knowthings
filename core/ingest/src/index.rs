//! Working rows and the private fingerprint cache commit together. No cache is shipped.
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

use anyhow::{Result, ensure};
use common::analyzer::Analyzer;
use common::layout::{DATABASE_SQL, LAYOUT_VERSION, stable_id};
use common::model::{DIMS, Device, Model};
use common::vectors::{BITS_BLOCK_PASSAGES, BITS_BYTES, BITS_METHOD, BYTES_METHOD, to_bits, to_bytes};
use rusqlite::{Connection, OptionalExtension, params};
use sha2::{Digest, Sha256};

use crate::extract::Output;
use crate::walk::{Entry, extension};
use crate::{DocOut, doc_id, insert_doc, name_words, prepare_doc};

/// The keeper's lookups by content, beside the working database and never shipped.
pub const LOCAL_SQL: &str = "
    CREATE TABLE IF NOT EXISTS local.fingerprint(file_id INTEGER PRIMARY KEY, hash BLOB);
    CREATE TABLE IF NOT EXISTS local.keys(doc_id INTEGER PRIMARY KEY, copy BLOB, version TEXT);
    CREATE TABLE IF NOT EXISTS local.text_key(text_id INTEGER PRIMARY KEY, hash BLOB NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS local.passage_key(passage_id INTEGER PRIMARY KEY, hash BLOB NOT NULL UNIQUE);";

/// What makes two stored texts one: their exact bytes (ADR-019).
pub fn text_key(text: &str) -> [u8; 16] {
    Sha256::digest(text)[..16].try_into().unwrap()
}

pub(crate) const TEXT: &str = "SELECT group_concat(p.text,'' ORDER BY start_byte) FROM passage_place JOIN passage p USING(passage_id) WHERE text_id=?";

pub fn open(build: &Path, preview: bool) -> Result<Connection> {
    let path = build.join("working.sqlite");
    let seed = build.join("knowthings-v1.sqlite");
    let cache = build.join("cache.sqlite");
    if !preview && !path.try_exists()? && seed.try_exists()? {
        let mut temp = tempfile::NamedTempFile::new_in(build)?;
        std::io::copy(&mut std::fs::File::open(&seed)?, &mut temp)?;
        temp.as_file().sync_all()?;
        temp.persist_noclobber(&path)?;
    }
    let mut db = if preview {
        let source = if path.try_exists()? { &path } else { &seed };
        if source.try_exists()? {
            Connection::open_with_flags(source, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?
        } else {
            Connection::open_in_memory()?
        }
    } else {
        Connection::open(&path)?
    };
    if !db.table_exists(None, "file")? {
        let tx = db.transaction()?;
        tx.execute_batch(DATABASE_SQL)?;
        tx.commit()?;
    }
    db.execute_batch("PRAGMA foreign_keys=ON; PRAGMA cache_size=-200000;")?;
    if preview && !cache.try_exists()? {
        db.execute_batch("CREATE TEMP TABLE fingerprint(file_id INTEGER PRIMARY KEY, hash BLOB)")?;
    } else {
        db.execute("ATTACH DATABASE ?1 AS local", [cache.to_string_lossy()])?;
        db.execute_batch(LOCAL_SQL)?;
    }
    let version: Option<String> =
        db.query_row("SELECT value FROM meta WHERE key='layout_version'", [], |r| r.get(0)).optional()?;
    ensure!(version.as_deref().is_none_or(|v| v == LAYOUT_VERSION), "unsupported layout");
    if !preview {
        content_keys(&mut db)?;
    }
    Ok(db)
}

// A database seeded from a publication has no lookups yet. Compute them once, locally.
fn content_keys(db: &mut Connection) -> Result<()> {
    let tx = db.transaction()?;
    for (table, texts) in [
        ("passage_key", "SELECT passage_id,text FROM passage WHERE passage_id NOT IN (SELECT passage_id FROM local.passage_key)".to_owned()),
        ("text_key", format!("SELECT text_id,({}) FROM document_text t WHERE text_id NOT IN (SELECT text_id FROM local.text_key)", TEXT.replace('?', "t.text_id"))),
    ] {
        let mut save = tx.prepare(&format!("INSERT INTO local.{table} VALUES(?,?)"))?;
        let mut st = tx.prepare(&texts)?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            save.execute(params![r.get::<_, i64>(0)?, text_key(r.get_ref(1)?.as_str()?)])?;
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn version(name: &str, project: Option<i64>) -> Option<String> {
    let stem = crate::EXT_SUFFIX.replace(name, "").to_lowercase();
    let skel = crate::VERSION_NOISE.replace_all(&stem, "");
    (skel.chars().count() >= 4).then(|| format!("{project:?}\u{1}{skel}"))
}

pub fn copy_key(text: &str) -> [u8; 32] {
    Sha256::digest(text.split_whitespace().collect::<Vec<_>>().join(" ")).into()
}

// The seed lacks fingerprints. Compute normalized text keys just once, locally.
pub fn groups(db: &mut Connection, gate: &Mutex<bool>) -> Result<()> {
    let tx = db.transaction()?;
    let mut docs = tx.prepare(
        "SELECT doc_id,name,d.project_id,text_id FROM document d JOIN file USING(file_id)
        LEFT JOIN local.keys k USING(doc_id) WHERE k.copy IS NULL",
    )?;
    let mut text = tx.prepare(TEXT)?;
    let mut save = tx.prepare("INSERT INTO local.keys VALUES(?,?,?)")?;
    let mut rows = docs.query([])?;
    while let Some(r) = rows.next()? {
        ensure!(!*gate.lock().unwrap(), "stopped");
        let id: i64 = r.get(0)?;
        let body: String = text.query_row([r.get::<_, i64>(3)?], |r| r.get(0))?;
        save.execute(params![id, copy_key(&body), version(r.get_ref(1)?.as_str()?, r.get(2)?)])?;
    }
    drop(rows);
    drop((docs, text, save));
    tx.execute_batch(
        "WITH groups AS MATERIALIZED (
        SELECT doc_id,min(doc_id) OVER(PARTITION BY copy) c,
        CASE WHEN version IS NOT NULL AND count(*) OVER(PARTITION BY version)>1
            THEN min(doc_id) OVER(PARTITION BY version) END v FROM local.keys)
        UPDATE document SET copy_group=c,version_group=v FROM groups g
        WHERE document.doc_id=g.doc_id AND (copy_group!=c OR version_group IS NOT v)",
    )?;
    tx.commit()?;
    Ok(())
}

const BLOCK: i64 = BITS_BLOCK_PASSAGES as i64;

/// The bits of a passage in `from`, a database of this connection. `block` keeps the last block read, so
/// passages asked for in the order of their ids read each block once.
pub(crate) fn bits_of<'a>(db: &Connection, from: &str, id: i64, block: &'a mut (i64, Vec<u8>)) -> Result<&'a [u8]> {
    let at = |first: i64| (id - first) as usize * BITS_BYTES;
    if block.0 == 0 || at(block.0) + BITS_BYTES > block.1.len() {
        *block = db.query_row(
            &format!("SELECT first_passage_id,bits FROM {from}.passage_bits WHERE first_passage_id<=? ORDER BY 1 DESC LIMIT 1"),
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
    }
    Ok(&block.1[at(block.0)..at(block.0) + BITS_BYTES])
}

/// How many passages have no vector yet.
pub fn without_vector(db: &Connection) -> Result<usize> {
    Ok(db.query_row("SELECT (SELECT count(*) FROM passage)-(SELECT count(*) FROM passage_vector)", [], |r| r.get(0))?)
}

/// What a batch still has to settle before it commits: changed bit blocks, and the passages that
/// lost a place. A passage goes only when the whole batch left it nowhere, so an edited or moved
/// text keeps the vectors of the passages it still holds.
#[derive(Default)]
pub struct Bits {
    blocks: BTreeMap<i64, Vec<u8>>,
    loose: BTreeSet<i64>,
}

impl Bits {
    pub(crate) fn set(&mut self, db: &Connection, id: i64, bits: &[u8]) -> Result<()> {
        let first = (id - 1) / BLOCK * BLOCK + 1;
        let at = (id - first) as usize * BITS_BYTES;
        let data = match self.blocks.entry(first) {
            std::collections::btree_map::Entry::Occupied(e) => e.into_mut(),
            std::collections::btree_map::Entry::Vacant(e) => e.insert(
                db.prepare_cached("SELECT bits FROM passage_bits WHERE first_passage_id=?")?
                    .query_row([first], |r| r.get(0))
                    .optional()?
                    .unwrap_or_default(),
            ),
        };
        data.resize(data.len().max(at + BITS_BYTES), 0);
        data[at..at + BITS_BYTES].copy_from_slice(bits);
        Ok(())
    }

    pub fn save(mut self, db: &Connection) -> Result<()> {
        for id in std::mem::take(&mut self.loose) {
            if db.prepare_cached("SELECT 1 FROM passage_place WHERE passage_id=?")?.exists([id])? {
                continue;
            }
            self.set(db, id, &[0; BITS_BYTES])?;
            for sql in [
                "DELETE FROM passage_index WHERE rowid=?",
                "DELETE FROM passage_vector WHERE passage_id=?",
                "DELETE FROM local.passage_key WHERE passage_id=?",
                "DELETE FROM passage WHERE passage_id=?",
            ] {
                db.prepare_cached(sql)?.execute([id])?;
            }
        }
        if self.blocks.is_empty() {
            return Ok(());
        }
        let max: i64 = db.query_row("SELECT coalesce(max(passage_id),0) FROM passage", [], |r| r.get(0))?;
        db.execute("DELETE FROM passage_bits WHERE first_passage_id>?", [max])?;
        // Deleting the tail can leave an older untouched block ending in a gap.
        db.execute(
            "UPDATE passage_bits SET bits=substr(bits,1,?1) WHERE first_passage_id=?2 AND length(bits)>?1",
            params![((max - 1) % BLOCK + 1) * BITS_BYTES as i64, (max - 1) / BLOCK * BLOCK + 1],
        )?;
        let mut put = db.prepare("INSERT OR REPLACE INTO passage_bits VALUES(?,?)")?;
        for (first, mut data) in self.blocks {
            if first <= max {
                data.truncate((max - first + 1) as usize * BITS_BYTES);
                put.execute(params![first, data])?;
            }
        }
        Ok(())
    }
}

pub fn remove(db: &Connection, path: &str, bits: &mut Bits) -> Result<()> {
    let file = stable_id(path);
    let docs = db
        .prepare_cached("SELECT doc_id,text_id FROM document WHERE file_id=?")?
        .query_map([file], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<Vec<(i64, i64)>>>()?;
    for (id, text) in docs {
        for sql in [
            "DELETE FROM document_index WHERE rowid=?",
            "DELETE FROM card_source WHERE doc_id=?",
            "DELETE FROM local.keys WHERE doc_id=?",
            "DELETE FROM document WHERE doc_id=?",
        ] {
            db.prepare_cached(sql)?.execute([id])?;
        }
        if db.prepare_cached("SELECT 1 FROM document WHERE text_id=?")?.exists([text])? {
            continue;
        }
        for p in db.prepare_cached("SELECT passage_id FROM passage_place WHERE text_id=?")?.query_map([text], |r| r.get(0))? {
            bits.loose.insert(p?);
        }
        for sql in [
            "DELETE FROM passage_place WHERE text_id=?",
            "DELETE FROM local.text_key WHERE text_id=?",
            "DELETE FROM document_text WHERE text_id=?",
        ] {
            db.prepare_cached(sql)?.execute([text])?;
        }
    }
    db.prepare_cached("DELETE FROM local.fingerprint WHERE file_id=?")?.execute([file])?;
    db.prepare_cached("DELETE FROM file WHERE file_id=?")?.execute([file])?;
    Ok(())
}

fn project(e: &Entry) -> Option<i64> {
    e.project.as_ref().map(|p| stable_id(&format!("project/{p}")))
}

pub(crate) fn head(text: &str) -> String {
    text.lines().next().unwrap_or_default().chars().take(1500).collect()
}

pub fn prepare(analyzer: &Analyzer, path: &str, e: &Entry, out: &mut Output) -> Result<Vec<DocOut>> {
    let (folder, name) = path.rsplit_once('/').unwrap();
    out.documents
        .drain(..)
        .map(|d| {
            prepare_doc(
                analyzer,
                path,
                name,
                folder,
                &head(&d.text),
                project(e),
                d.name,
                out.date.clone(),
                out.date.as_ref().map(|_| "day"),
                d.kind,
                d.pages,
                d.text,
                String::new(),
                false,
            )
        })
        .collect()
}

pub fn insert(
    db: &Connection,
    path: &str,
    e: &Entry,
    out: &Output,
    docs: Vec<DocOut>,
    hash: Option<Vec<u8>>,
    next: &mut i64,
) -> Result<()> {
    let (folder, name) = path.rsplit_once('/').unwrap();
    let ext = extension(Path::new(name));
    let file = stable_id(path);
    db.prepare_cached("INSERT INTO file VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")?.execute(params![
        file,
        project(e),
        path,
        folder,
        name,
        ext,
        e.size,
        e.modified,
        if out.reason.is_none() { "read" } else { "not_read" },
        out.reason,
        out.date,
        out.date.as_ref().map(|_| "day")
    ])?;
    if out.partial {
        db.prepare_cached("INSERT INTO partial_file VALUES(?)")?.execute([file])?;
    }
    if let Some(hash) = hash {
        db.prepare_cached("INSERT INTO local.fingerprint VALUES(?,?)")?.execute(params![file, hash])?;
    }
    for d in docs {
        insert_doc(db, &d, next)?;
        db.prepare_cached("INSERT INTO local.keys VALUES(?,?,?)")?.execute(params![
            d.doc_id,
            d.copy_key,
            d.version_key
        ])?;
    }
    Ok(())
}

// Content is identical. Keep all passage ids, vectors, and card references.
pub fn relocate(db: &Connection, from: &str, to: &str, e: &Entry, analyzer: &Analyzer) -> Result<()> {
    let old = stable_id(from);
    let file = stable_id(to);
    let (folder, name) = to.rsplit_once('/').unwrap();
    let ext = extension(Path::new(name));
    db.execute_batch("PRAGMA defer_foreign_keys=ON")?;
    db.execute(
        "UPDATE file SET file_id=?,project_id=?,path=?,folder=?,name=?,extension=?,modified_at=? WHERE file_id=?",
        params![file, project(e), to, folder, name, ext, e.modified, old],
    )?;
    db.execute("UPDATE local.fingerprint SET file_id=? WHERE file_id=?", params![file, old])?;
    let mut st = db.prepare("SELECT doc_id,part,text_id FROM document WHERE file_id=?")?;
    let docs = st
        .query_map([old], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<Vec<(i64, Option<String>, i64)>>>()?;
    for (old_id, part, text) in docs {
        let text: String = db.query_row(TEXT, [text], |r| r.get(0))?;
        let id = doc_id(to, part.as_deref());
        db.execute(
            "UPDATE document SET doc_id=?,file_id=?,project_id=? WHERE doc_id=?",
            params![id, file, project(e), old_id],
        )?;
        db.execute("UPDATE card_source SET doc_id=? WHERE doc_id=?", params![id, old_id])?;
        db.execute(
            "UPDATE local.keys SET doc_id=?,version=? WHERE doc_id=?",
            params![id, version(name, project(e)), old_id],
        )?;
        db.execute("DELETE FROM document_index WHERE rowid=?", [old_id])?;
        let [idx_name, idx_folder, idx_head] = name_words(analyzer, name, folder, &head(&text))?;
        db.execute(
            "INSERT INTO document_index(rowid,file_name,folder_path,first_line) VALUES(?,?,?,?)",
            params![id, idx_name, idx_folder, idx_head],
        )?;
    }
    Ok(())
}

pub fn vectors(db: &mut Connection, build: &Path, gate: &Mutex<bool>, mut progress: impl FnMut(usize)) -> Result<()> {
    let mut last = 0i64;
    let mut model = None;
    let mut done = 0;
    let start = Instant::now();
    loop {
        ensure!(!*gate.lock().unwrap(), "stopped");
        let rows: Vec<(i64, String)> = db
            .prepare_cached(
                "SELECT t.passage_id,text FROM passage t
            LEFT JOIN passage_vector v USING(passage_id) WHERE t.passage_id>? AND v.passage_id IS NULL
            ORDER BY t.passage_id LIMIT 512",
            )?
            .query_map([last], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        if rows.is_empty() {
            break;
        }
        if model.is_none() {
            model = Some(Model::load(
                &build.join("model/fp32/model.onnx"),
                &build.join("model/tokenizer.json"),
                8,
                Device::Gpu,
            )?);
        }
        let texts: Vec<_> = rows.iter().map(|(_, s)| s.trim()).collect();
        let vs = model.as_mut().unwrap().embed_sorted(&texts, 64)?;
        ensure!(vs.len() == rows.len(), "incomplete vectors");
        let tx = db.transaction()?;
        let mut bits = Bits::default();
        for ((id, _), v) in rows.into_iter().zip(vs) {
            ensure!(v.len() == DIMS && v.iter().all(|x| x.is_finite()), "invalid vector");
            tx.prepare_cached("INSERT INTO passage_vector VALUES(?,?)")?.execute(params![id, to_bytes(&v)])?;
            bits.set(&tx, id, &to_bits(&v))?;
            last = id;
            done += 1;
        }
        bits.save(&tx)?;
        tx.commit()?;
        progress(done);
    }
    eprintln!("vectors: {done} in {:.2}s", start.elapsed().as_secs_f64());
    Ok(())
}

pub fn finish(db: &mut Connection, root: &Path, day: &str, analyzer: &Analyzer) -> Result<()> {
    let tx = db.transaction()?;
    for (key, value) in [
        ("layout_version", LAYOUT_VERSION.into()),
        ("built_at", crate::now_iso()),
        ("read_up_to", day.into()),
        ("archive_root", root.to_string_lossy().into_owned()),
        ("analyzer_name", "kiwi".into()),
        ("analyzer_version", analyzer.version().into()),
        ("analyzer_settings", analyzer.settings_json()),
        ("model_name", "bge-m3".into()),
        ("model_version", "BAAI/bge-m3, passages embedded at full precision on a GPU".into()),
        ("vector_dims", DIMS.to_string()),
        ("vector_bytes_method", BYTES_METHOD.into()),
        ("vector_bits_method", BITS_METHOD.into()),
        ("bits_block_passages", BITS_BLOCK_PASSAGES.to_string()),
    ] {
        tx.execute("INSERT OR REPLACE INTO meta VALUES(?,?)", [key, &value])?;
    }
    tx.execute_batch(
        "INSERT OR REPLACE INTO meta VALUES
        ('count_projects',(SELECT count(*) FROM project)),('count_files',(SELECT count(*) FROM file)),
        ('count_files_read',(SELECT count(*) FROM file WHERE state='read')),
        ('count_documents',(SELECT count(*) FROM document)),('count_passages',(SELECT count(*) FROM passage))",
    )?;
    tx.commit()?;
    let ok: bool = db.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check)
        AND (SELECT count(*) FROM document_index)=(SELECT count(*) FROM document)
        AND (SELECT count(DISTINCT text_id) FROM document)=(SELECT count(*) FROM document_text)
        AND (SELECT count(DISTINCT text_id) FROM passage_place)=(SELECT count(*) FROM document_text WHERE byte_count>0)
        AND (SELECT count(DISTINCT passage_id) FROM passage_place)=(SELECT count(*) FROM passage)
        AND (SELECT count(*) FROM passage_index)=(SELECT count(*) FROM passage)
        AND (SELECT count(*) FROM passage_vector)=(SELECT count(*) FROM passage)
        AND (SELECT coalesce(sum(length(bits)),0) FROM passage_bits)=(SELECT coalesce(max(passage_id),0)*? FROM passage)",
        [BITS_BYTES],
        |r| r.get(0),
    )?;
    ensure!(
        ok && db.query_row("PRAGMA main.quick_check(1)", [], |r| r.get::<_, String>(0))? == "ok",
        "database failed verification"
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A passage of its own: a line long enough to be cut at its end.
    fn line(c: char) -> String {
        format!("{}\n", c.to_string().repeat(400))
    }

    fn put(db: &Connection, path: &str, text: &str, next: &mut i64) -> Result<()> {
        let id = stable_id(path);
        db.execute("INSERT INTO file VALUES(?,NULL,?,'a','b','txt',1,'','read',NULL,NULL,NULL)", params![id, path])?;
        let passages = crate::passages::passages(text);
        let words = vec!["word".to_owned(); passages.len()];
        let doc = DocOut {
            doc_id: id,
            bundle_id: String::new(),
            file_id: id,
            project_id: None,
            part: None,
            date: None,
            prec: None,
            kind: "txt".into(),
            pages: None,
            text: text.to_owned(),
            passages,
            idx_name: String::new(),
            idx_folder: String::new(),
            idx_head: String::new(),
            p_body: words.clone(),
            p_grams: words,
            copy_key: copy_key(text),
            version_key: None,
        };
        insert_doc(db, &doc, next)?;
        Ok(())
    }

    fn count(db: &Connection, of: &str) -> i64 {
        db.query_row(&format!("SELECT count(*) FROM {of}"), [], |r| r.get(0)).unwrap()
    }

    fn read(db: &Connection, path: &str) -> String {
        let text = db.query_row("SELECT text_id FROM document WHERE doc_id=?", [stable_id(path)], |r| r.get::<_, i64>(0));
        db.query_row(TEXT, [text.unwrap()], |r| r.get(0)).unwrap()
    }

    #[test]
    fn a_passage_is_stored_once_and_goes_with_its_last_place() -> Result<()> {
        let scratch = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.scratch");
        std::fs::create_dir_all(&scratch)?;
        let dir = tempfile::tempdir_in(scratch)?;
        let mut db = open(dir.path(), false)?;
        assert_eq!(db.query_row("PRAGMA main.page_size", [], |r| r.get::<_, i64>(0))?, 16384);

        let [a, b, c] = ['a', 'b', 'c'].map(line);
        let mut next = 1;
        let tx = db.transaction()?;
        put(&tx, "one", &format!("{a}{b}{a}"), &mut next)?;
        put(&tx, "same", &format!("{a}{b}{a}"), &mut next)?;
        put(&tx, "other", &format!("{b}{c}"), &mut next)?;
        let mut bits = Bits::default();
        for id in 1..next {
            tx.execute("INSERT INTO passage_vector VALUES(?,x'01')", [id])?;
            bits.set(&tx, id, &[id as u8; BITS_BYTES])?;
        }
        bits.save(&tx)?;
        tx.commit()?;
        assert_eq!([count(&db, "passage"), count(&db, "document_text"), count(&db, "passage_place")], [3, 2, 5]);
        assert_eq!(read(&db, "same"), format!("{a}{b}{a}"));

        // One of two copies goes: nothing else does.
        let tx = db.transaction()?;
        let mut bits = Bits::default();
        remove(&tx, "one", &mut bits)?;
        bits.save(&tx)?;
        tx.commit()?;
        assert_eq!([count(&db, "passage"), count(&db, "document_text")], [3, 2]);

        // An edited text keeps the vector of a passage no other text holds.
        let tx = db.transaction()?;
        let mut bits = Bits::default();
        remove(&tx, "other", &mut bits)?;
        put(&tx, "other", &format!("{c}{b}"), &mut next)?;
        bits.save(&tx)?;
        tx.commit()?;
        assert_eq!([count(&db, "passage"), count(&db, "passage_vector"), next], [3, 3, 4]);
        assert_eq!(read(&db, "other"), format!("{c}{b}"));

        // The last place goes: so does the passage, with its words, vector and bits.
        let tx = db.transaction()?;
        let mut bits = Bits::default();
        remove(&tx, "same", &mut bits)?;
        bits.save(&tx)?;
        tx.commit()?;
        for table in ["passage", "passage_index", "passage_vector", "local.passage_key"] {
            assert_eq!(count(&db, table), 2, "{table}");
        }
        let left: Vec<u8> = db.query_row("SELECT bits FROM passage_bits", [], |r| r.get(0))?;
        assert_eq!(left, [[0; BITS_BYTES], [2; BITS_BYTES], [3; BITS_BYTES]].concat());

        // Lookups lost with the cache are made again.
        drop(db);
        std::fs::remove_file(dir.path().join("cache.sqlite"))?;
        let db = open(dir.path(), false)?;
        put(&db, "back", &format!("{c}{b}"), &mut next)?;
        assert_eq!([count(&db, "passage"), count(&db, "document_text"), next], [2, 1, 4]);
        Ok(())
    }

    /// The parts keep the project and the date once per file (`contracts/catalogue.sql`). Needs Kiwi:
    /// set KNOWTHINGS_KIWI_DIR to a folder with `kiwi.dll` and `model/`.
    #[test]
    fn documents_have_the_project_and_date_of_their_file() -> Result<()> {
        let Some(kiwi) = std::env::var_os("KNOWTHINGS_KIWI_DIR") else {
            eprintln!("skipped: KNOWTHINGS_KIWI_DIR not set");
            return Ok(());
        };
        let analyzer = Analyzer::load(Path::new(&kiwi))?;
        let dir = tempfile::tempdir()?;
        let mut db = open(dir.path(), false)?;
        let db = db.transaction()?;
        for name in ["one", "two"] {
            let id = stable_id(&format!("project/{name}"));
            db.execute("INSERT INTO project(project_id,folder_name,name) VALUES(?1,?2,?2)", params![id, name])?;
        }
        let document = |name| serde_json::json!({"name":name,"kind":"mail","text":"a letter","pages":null,"flags":[]});
        let mut out: Output = serde_json::from_value(serde_json::json!({
            "id":1,"state":"read","reason":null,"date":"2024-05-06","documents":[document(None),document(Some("plan.pdf"))]
        }))?;
        let entry = |project: &str| Entry {
            size: 1,
            modified: "2025-01-02T03:04:05+00:00".into(),
            project: (!project.is_empty()).then(|| project.into()),
        };
        let is_in = |project: &str| -> Result<()> {
            let (documents, same, name): (i64, i64, Option<String>) = db.query_row(
                "SELECT count(*), sum((d.project_id,d.date,d.date_precision) IS (f.project_id,f.date,f.date_precision)), max(p.name)
                 FROM document d JOIN file f USING(file_id) LEFT JOIN project p ON p.project_id=f.project_id
                 WHERE f.date='2024-05-06'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?;
            assert_eq!((documents, same, name.unwrap_or_default().as_str()), (2, 2, project));
            Ok(())
        };
        let docs = prepare(&analyzer, "share/one/a.eml", &entry("one"), &mut out)?;
        insert(&db, "share/one/a.eml", &entry("one"), &out, docs, None, &mut 1)?;
        is_in("one")?;
        relocate(&db, "share/one/a.eml", "share/two/b.eml", &entry("two"), &analyzer)?;
        is_in("two")?;
        relocate(&db, "share/two/b.eml", "share/b.eml", &entry(""), &analyzer)?;
        is_in("")
    }
}
