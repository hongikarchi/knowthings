//! Moves a layout 1 working database into layout 2 (ADR-019) without reading the archive again.
//! Text comes from the old database, word parts from analysing each distinct text once, and a
//! vector from any copy that has one; the next update embeds the passages left without.

use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

use anyhow::{Context, Result, ensure};
use common::analyzer::Analyzer;
use common::layout::DATABASE_SQL;
use common::vectors::BITS_BYTES;
use rayon::prelude::*;
use rusqlite::{Connection, OptionalExtension, params};

use crate::index::{Bits, LOCAL_SQL, groups, head, text_key};
use crate::{DocOut, insert_doc, prepare_doc, reuse};

/// Characters of text analysed side by side before each write.
const BATCH_BYTES: usize = 32_000_000;

struct Old {
    doc_id: i64,
    ids: Vec<i64>,
    text: String,
}

/// Attaches a database that must only be read.
pub(crate) fn attach(db: &Connection, name: &str, path: &Path) -> Result<()> {
    let path = std::path::absolute(path)?.to_string_lossy().replace('\\', "/");
    let path = path.replace('%', "%25").replace('?', "%3f").replace('#', "%23");
    db.execute(&format!("ATTACH DATABASE ?1 AS {name}"), [format!("file:///{path}?mode=ro")])?;
    Ok(())
}

/// Writes `working.sqlite` and `cache.sqlite` into the empty folder `out`. The old files are only read.
pub fn convert(working: &Path, cache: &Path, kiwi: &Path, out: &Path) -> Result<()> {
    let (new, local) = (out.join("working.sqlite"), out.join("cache.sqlite"));
    ensure!(!new.try_exists()? && !local.try_exists()?, "the output folder already holds a database");
    std::fs::create_dir_all(out)?;
    let old = Connection::open_with_flags(working, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let layout: String = old.query_row("SELECT value FROM meta WHERE key='layout_version'", [], |r| r.get(0))?;
    ensure!(layout == "1", "expected layout 1, found {layout}");
    // One read transaction for the whole run, instead of a file lock for every row.
    old.execute_batch("BEGIN")?;
    let analyzer = Analyzer::load(kiwi)?;
    let start = Instant::now();

    // A stopped run leaves only the partial names behind, and they are written again from nothing.
    let parts = [out.join("working.partial"), out.join("cache.partial")];
    for part in &parts {
        if part.try_exists()? {
            std::fs::remove_file(part)?;
        }
    }
    let mut db = Connection::open(&parts[0])?;
    db.execute_batch("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA cache_size=-300000; PRAGMA foreign_keys=OFF;")?;
    db.execute_batch(DATABASE_SQL)?;
    db.execute("ATTACH DATABASE ?1 AS local", [parts[1].to_string_lossy()])?;
    attach(&db, "old", working)?;
    attach(&db, "old_local", cache)?;
    db.execute_batch("PRAGMA local.journal_mode=OFF; PRAGMA local.synchronous=OFF; PRAGMA local.cache_size=-300000;")?;
    db.execute_batch(LOCAL_SQL)?;
    let last: i64 = old.query_row("SELECT coalesce(max(passage_id),0) FROM passage", [], |r| r.get(0))?;
    let mut new_id = vec![0u32; last as usize + 1];
    let mut next = 1i64;
    {
        let mut st = old.prepare("SELECT doc_id, passage_id, text FROM passage JOIN passage_text USING(passage_id) ORDER BY passage_id")?;
        let mut rows = st.query([])?;
        let (mut batch, mut bytes): (Vec<Old>, usize) = (Vec::new(), 0);
        let mut more = true;
        while more {
            let row = rows.next()?;
            more = row.is_some();
            let mut begin = None;
            if let Some(r) = row {
                let (doc_id, id, text) = (r.get(0)?, r.get(1)?, r.get_ref(2)?.as_str()?);
                match batch.last_mut().filter(|d| d.doc_id == doc_id) {
                    Some(d) => {
                        d.ids.push(id);
                        d.text.push_str(text);
                        bytes += text.len();
                        continue;
                    }
                    None => begin = Some(Old { doc_id, ids: vec![id], text: text.to_owned() }),
                }
            }
            if bytes >= BATCH_BYTES || !more {
                write(&mut db, &analyzer, std::mem::take(&mut batch), &mut next, &mut new_id)?;
                bytes = 0;
                eprintln!("text: passage {} of {last}, {} distinct, {:.0} s", rows_done(&new_id), next - 1, start.elapsed().as_secs_f64());
            }
            if let Some(d) = begin {
                bytes += d.text.len();
                batch.push(d);
            }
        }
    }
    // Copied after the text: a million rows before it leave the process's heap in pieces, and the
    // analyzer's threads then wait for one another at a tenth of their speed.
    let tx = db.transaction()?;
    for table in ["meta", "project", "project_alias", "card", "file"] {
        tx.execute_batch(&format!("INSERT INTO main.{table} SELECT * FROM old.{table}"))?;
    }
    if tx.table_exists(Some("old"), "partial_file")? {
        tx.execute_batch("INSERT INTO main.partial_file SELECT * FROM old.partial_file")?;
    }
    if tx.table_exists(Some("old_local"), "fingerprint")? {
        tx.execute_batch("INSERT INTO local.fingerprint SELECT * FROM old_local.fingerprint")?;
    }
    // Without it the next update would take every fingerprint for a whole reading.
    if tx.table_exists(Some("old_local"), "whole")? {
        tx.execute_batch(reuse::TABLE)?;
        tx.execute_batch("INSERT INTO local.whole SELECT file_id,hash,reader FROM old_local.whole")?;
    }
    tx.commit()?;
    let lost: i64 =
        db.query_row("SELECT (SELECT count(*) FROM old.document)-(SELECT count(*) FROM main.document)", [], |r| r.get(0))?;
    ensure!(lost == 0, "{lost} documents have no text");
    names(&old, &mut db)?;
    eprintln!("names: {:.0} s", start.elapsed().as_secs_f64());
    db.execute_batch(
        "INSERT INTO main.card_source SELECT * FROM old.card_source;
        INSERT INTO passage_index(passage_index) VALUES('optimize');
        INSERT INTO document_index(document_index) VALUES('optimize');",
    )?;
    eprintln!("word indexes: {:.0} s", start.elapsed().as_secs_f64());

    // The first copy with a vector gives it to the passage.
    let mut have = vec![false; next as usize];
    let mut bits = Bits::default();
    let tx = db.transaction()?;
    {
        let mut get = old.prepare("SELECT vector FROM passage_vector WHERE passage_id=?")?;
        let mut block = old.prepare("SELECT first_passage_id, bits FROM passage_bits WHERE first_passage_id<=? ORDER BY first_passage_id DESC LIMIT 1")?;
        let mut put = tx.prepare("INSERT INTO passage_vector VALUES (?,?)")?;
        let (mut first, mut data): (i64, Vec<u8>) = (0, Vec::new());
        for (id, &to) in new_id.iter().enumerate().filter(|(_, to)| **to > 0) {
            if have[to as usize] {
                continue;
            }
            let Some(vector) = get.query_row([id as i64], |r| r.get::<_, Vec<u8>>(0)).optional()? else { continue };
            let at = |first: i64| (id as i64 - first) as usize * BITS_BYTES;
            if first == 0 || at(first) + BITS_BYTES > data.len() {
                (first, data) = block.query_row([id as i64], |r| Ok((r.get(0)?, r.get(1)?)))?;
            }
            put.execute(params![to, vector])?;
            bits.set(&tx, to as i64, &data[at(first)..at(first) + BITS_BYTES])?;
            have[to as usize] = true;
        }
    }
    bits.save(&tx)?;
    tx.commit()?;
    let missing = have.iter().skip(1).filter(|h| !**h).count();
    eprintln!("{} distinct passages, {missing} without a vector, {:.0} s", next - 1, start.elapsed().as_secs_f64());

    groups(&mut db, &Mutex::new(false))?;
    let tx = db.transaction()?;
    tx.execute("UPDATE meta SET value=? WHERE key='layout_version'", [common::layout::LAYOUT_VERSION])?;
    tx.execute("UPDATE meta SET value=(SELECT count(*) FROM passage) WHERE key='count_passages'", [])?;
    tx.commit()?;
    ensure!(db.query_row("SELECT NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check)", [], |r| r.get::<_, bool>(0))?, "a row names one that is missing");
    drop(old);
    db.close().map_err(|(_, e)| e)?;
    // The cache first: without a working database beside it, a rerun starts over.
    std::fs::rename(&parts[1], &local)?;
    std::fs::rename(&parts[0], &new)?;
    Ok(())
}

/// Gives every document the words of its name, folder and first line that the old index holds. The
/// first documents (ADR-011) had them from fields the database does not keep, so writing them anew
/// would change what a search finds.
pub fn names(old: &Connection, db: &mut Connection) -> Result<()> {
    const COLUMNS: [&str; 3] = ["file_name", "folder_path", "first_line"];
    old.execute_batch("CREATE VIRTUAL TABLE temp.words USING fts5vocab(main, document_index, instance)")?;
    let mut terms: Vec<String> = Vec::new();
    // (document, column, place in the column, term)
    let mut places: Vec<(i64, u8, u32, u32)> = Vec::new();
    let mut st = old.prepare("SELECT col, doc, offset, term FROM temp.words WHERE col NOT IN ('body','body_bigrams')")?;
    let mut rows = st.query([])?;
    while let Some(r) = rows.next()? {
        let column = r.get_ref(0)?.as_str()?;
        let column = COLUMNS.iter().position(|c| *c == column).context("unknown column")? as u8;
        let term = r.get_ref(3)?.as_str()?;
        if terms.last().is_none_or(|t| t != term) {
            terms.push(term.to_owned());
        }
        places.push((r.get(1)?, column, r.get(2)?, terms.len() as u32 - 1));
    }
    places.par_sort_unstable();
    let tx = db.transaction()?;
    tx.execute("INSERT INTO document_index(document_index) VALUES('delete-all')", [])?;
    {
        let mut put = tx.prepare("INSERT INTO document_index(rowid,file_name,folder_path,first_line) VALUES(?,?,?,?)")?;
        let mut docs = tx.prepare("SELECT doc_id FROM document ORDER BY doc_id")?;
        let mut docs = docs.query([])?;
        let mut left = places.as_slice();
        while let Some(r) = docs.next()? {
            let id: i64 = r.get(0)?;
            let (own, rest) = left.split_at(left.partition_point(|p| p.0 <= id));
            left = rest;
            let [name, folder, head] = [0, 1, 2].map(|c| {
                own.iter().filter(|p| p.1 == c).map(|p| terms[p.3 as usize].as_str()).collect::<Vec<_>>().join(" ")
            });
            put.execute(params![id, name, folder, head])?;
        }
    }
    tx.commit()?;
    Ok(())
}

fn rows_done(new_id: &[u32]) -> usize {
    new_id.iter().rposition(|&n| n > 0).unwrap_or(0)
}

fn write(db: &mut Connection, analyzer: &Analyzer, batch: Vec<Old>, next: &mut i64, new_id: &mut [u32]) -> Result<()> {
    let tx = db.transaction()?;
    {
        let mut find = tx.prepare_cached("SELECT 1 FROM local.text_key WHERE hash=?")?;
        let mut row = tx.prepare_cached(
            "SELECT f.path, d.part, d.project_id, d.date, d.date_precision, d.kind, d.pages FROM old.document d JOIN old.file f USING(file_id) WHERE doc_id=?",
        )?;
        let mut facts = Vec::with_capacity(batch.len());
        for old in batch {
            let known = find.exists([text_key(&old.text)])?;
            let doc = row.query_row([old.doc_id], |r| {
                let precision: Option<String> = r.get(4)?;
                Ok(Facts {
                    path: r.get(0)?,
                    part: r.get(1)?,
                    project: r.get(2)?,
                    date: r.get(3)?,
                    precision: ["day", "month", "year"].into_iter().find(|p| Some(*p) == precision.as_deref()),
                    kind: r.get(5)?,
                    pages: r.get(6)?,
                })
            })?;
            facts.push((old, doc, known));
        }
        let docs: Vec<(Vec<i64>, DocOut)> = facts
            .into_par_iter()
            .map(|(old, f, known)| {
                let (folder, name) = f.path.rsplit_once('/').unwrap_or(("", &f.path));
                let head = head(&old.text);
                let doc = prepare_doc(
                    analyzer, &f.path, name, folder, &head, f.project, f.part, f.date, f.precision, f.kind,
                    f.pages, old.text, String::new(), known,
                )?;
                ensure!(doc.doc_id == old.doc_id && doc.passages.len() == old.ids.len(), "a document was cut differently");
                Ok((old.ids, doc))
            })
            .collect::<Result<_>>()?;
        for (ids, doc) in docs {
            for (old, new) in ids.into_iter().zip(insert_doc(&tx, &doc, next)?) {
                new_id[old as usize] = new as u32;
            }
            tx.prepare_cached("INSERT INTO local.keys VALUES(?,?,?)")?.execute(params![doc.doc_id, doc.copy_key, doc.version_key])?;
        }
    }
    tx.commit()?;
    Ok(())
}

struct Facts {
    path: String,
    part: Option<String>,
    project: Option<i64>,
    date: Option<String>,
    precision: Option<&'static str>,
    kind: String,
    pages: Option<i64>,
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Needs Kiwi: set KNOWTHINGS_KIWI_DIR to a folder with `kiwi.dll` and `model/`.
    #[test]
    fn layout_1_keeps_its_text_vectors_and_facts() -> Result<()> {
        let Some(kiwi) = std::env::var_os("KNOWTHINGS_KIWI_DIR") else {
            eprintln!("skipped: KNOWTHINGS_KIWI_DIR not set");
            return Ok(());
        };
        let scratch = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.scratch");
        std::fs::create_dir_all(&scratch)?;
        let dir = tempfile::tempdir_in(scratch)?;
        let (working, cache, out) = (dir.path().join("old.sqlite"), dir.path().join("cache.sqlite"), dir.path().join("new"));
        Connection::open(&cache)?.execute_batch(
            "CREATE TABLE fingerprint(file_id INTEGER PRIMARY KEY, hash BLOB);
            CREATE TABLE whole(file_id INTEGER PRIMARY KEY, hash BLOB NOT NULL, reader INTEGER NOT NULL);
            INSERT INTO fingerprint VALUES(1,x'01'),(2,x'02'),(3,NULL);
            INSERT INTO whole VALUES(1,x'01',4);",
        )?;
        let old = Connection::open(&working)?;
        old.execute_batch(
            "CREATE TABLE meta(key, value);
            CREATE TABLE project(project_id INTEGER PRIMARY KEY, folder_name, name, start_month, period, use, size, client_kind);
            CREATE TABLE project_alias(alias, alias_written, project_id, source);
            CREATE TABLE card(card_id INTEGER PRIMARY KEY, project_id, field, text);
            CREATE TABLE card_source(card_id, doc_id);
            CREATE TABLE file(file_id INTEGER PRIMARY KEY, project_id, path, folder, name, extension, size_bytes, modified_at, state, reason, date, date_precision);
            CREATE TABLE document(doc_id INTEGER PRIMARY KEY, file_id, part, project_id, date, date_precision, kind, pages, char_count, byte_count, copy_group, version_group);
            CREATE TABLE passage(passage_id INTEGER PRIMARY KEY, doc_id, project_id, date, start_byte, byte_length);
            CREATE TABLE passage_text(passage_id INTEGER PRIMARY KEY, text);
            CREATE TABLE passage_vector(passage_id INTEGER PRIMARY KEY, vector);
            CREATE TABLE passage_bits(first_passage_id INTEGER PRIMARY KEY, bits);
            CREATE VIRTUAL TABLE document_index USING fts5(file_name, folder_path, first_line, body, body_bigrams, content='', contentless_delete=1);
            INSERT INTO meta VALUES('layout_version','1'),('count_passages','3');
            INSERT INTO project(project_id,folder_name,name) VALUES(1,'2401 Hall','Hall');",
        )?;
        let [a, b] = ['a', 'b'].map(|c| format!("{}\n", c.to_string().repeat(400)));
        // Two files share a passage, whose vector only the second one has.
        let mut passage = 0;
        let mut bits = Vec::new();
        for (path, passages) in [("s/one.txt", vec![&a]), ("s/two.txt", vec![&b, &a])] {
            let id = common::layout::stable_id(path);
            old.execute(
                "INSERT INTO file VALUES(?1,1,?2,'s',substr(?2,3),'txt',1,'','read',NULL,'2024-01-10','day')",
                params![id, path],
            )?;
            old.execute("INSERT INTO document VALUES(?1,?1,NULL,1,'2024-01-10','day','txt',NULL,0,0,?1,NULL)", [id])?;
            old.execute("INSERT INTO document_index(rowid,file_name,folder_path,first_line,body) VALUES(?,'n m n','f','kept','body')", [id])?;
            for text in passages {
                passage += 1;
                old.execute("INSERT INTO passage VALUES(?,?,1,'2024-01-10',0,0)", [passage, id])?;
                old.execute("INSERT INTO passage_text VALUES(?,?)", params![passage, text])?;
                if passage > 1 {
                    old.execute("INSERT INTO passage_vector VALUES(?,?)", params![passage, vec![passage as u8]])?;
                }
                bits.extend([passage as u8; BITS_BYTES]);
            }
        }
        old.execute("INSERT INTO passage_bits VALUES(1,?)", [bits])?;
        drop(old);

        convert(&working, &cache, Path::new(&kiwi), &out)?;
        let new = Connection::open(out.join("working.sqlite"))?;
        let rows: Vec<(String, String, Vec<u8>)> = new
            .prepare(
                "SELECT f.path, p.text, v.vector FROM file f JOIN document USING(file_id) JOIN passage_place USING(text_id)
                JOIN passage p USING(passage_id) JOIN passage_vector v USING(passage_id) ORDER BY f.path, start_byte",
            )?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let row = |path: &str, text: &String, vector: u8| (path.to_owned(), text.clone(), vec![vector]);
        assert_eq!(rows, [row("s/one.txt", &a, 3), row("s/two.txt", &b, 2), row("s/two.txt", &a, 3)]);
        let (version, passages, bits): (String, String, Vec<u8>) = new.query_row(
            "SELECT (SELECT value FROM meta WHERE key='layout_version'), (SELECT value FROM meta WHERE key='count_passages'), bits FROM passage_bits",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        assert_eq!((version.as_str(), passages.as_str()), ("2", "2"));
        assert_eq!(bits, [[3; BITS_BYTES], [2; BITS_BYTES]].concat());
        new.execute_batch("CREATE VIRTUAL TABLE temp.words USING fts5vocab(main, document_index, instance)")?;
        let words: String = new.query_row(
            "SELECT group_concat(term, ' ' ORDER BY col, offset) FROM temp.words WHERE doc=?",
            [common::layout::stable_id("s/one.txt")],
            |r| r.get(0),
        )?;
        assert_eq!(words, "n m n kept f");
        // The second file was not read whole, and the converted cache still says so.
        let cache_rows: String = Connection::open(out.join("cache.sqlite"))?.query_row(
            "SELECT group_concat(concat_ws(' ', file_id, quote(f.hash), quote(w.hash), quote(reader)), ', ' ORDER BY file_id)
            FROM fingerprint f LEFT JOIN whole w USING(file_id)",
            [],
            |r| r.get(0),
        )?;
        assert_eq!(cache_rows, "1 X'01' X'01' 4, 2 X'02' NULL NULL, 3 NULL NULL NULL");
        assert!(convert(&working, &cache, Path::new(&kiwi), &out).is_err(), "a finished database is never replaced");
        Ok(())
    }
}
