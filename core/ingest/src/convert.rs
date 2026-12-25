//! Moves a layout 1 working database into layout 2 (ADR-019) without reading the archive again.
//! Text comes from the old database, word parts from analysing each distinct text once, and a
//! vector from any copy that has one; the next update embeds the passages left without.

use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

use anyhow::{Result, ensure};
use common::analyzer::Analyzer;
use common::layout::DATABASE_SQL;
use common::vectors::BITS_BYTES;
use rayon::prelude::*;
use rusqlite::{Connection, OptionalExtension, params};

use crate::index::{Bits, LOCAL_SQL, groups, head, text_key};
use crate::{DocOut, insert_doc, prepare_doc};

/// Characters of text analysed side by side before each write.
const BATCH_BYTES: usize = 32_000_000;

struct Old {
    doc_id: i64,
    ids: Vec<i64>,
    text: String,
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
    db.execute_batch("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA cache_size=-1000000;")?;
    db.execute_batch(DATABASE_SQL)?;
    db.execute("ATTACH DATABASE ?1 AS local", [parts[1].to_string_lossy()])?;
    for (name, path) in [("old", working), ("old_local", cache)] {
        let path = std::path::absolute(path)?.to_string_lossy().replace('\\', "/");
        let path = path.replace('%', "%25").replace('?', "%3f").replace('#', "%23");
        db.execute(&format!("ATTACH DATABASE ?1 AS {name}"), [format!("file:///{path}?mode=ro")])?;
    }
    db.execute_batch("PRAGMA local.journal_mode=OFF; PRAGMA local.synchronous=OFF;")?;
    db.execute_batch(LOCAL_SQL)?;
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
    tx.commit()?;
    // A gigabyte of cached pages in the process's heap leaves the analyzer's threads waiting for one
    // another at a tenth of their speed.
    db.execute_batch("PRAGMA main.cache_size=-300000; PRAGMA local.cache_size=-300000; PRAGMA shrink_memory;")?;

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
    let lost: i64 =
        db.query_row("SELECT (SELECT count(*) FROM old.document)-(SELECT count(*) FROM main.document)", [], |r| r.get(0))?;
    ensure!(lost == 0, "{lost} documents have no text");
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
    drop(old);
    db.close().map_err(|(_, e)| e)?;
    // The cache first: without a working database beside it, a rerun starts over.
    std::fs::rename(&parts[1], &local)?;
    std::fs::rename(&parts[0], &new)?;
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
            "SELECT f.path, d.part, d.project_id, d.date, d.date_precision, d.kind, d.pages FROM old.document d JOIN main.file f USING(file_id) WHERE doc_id=?",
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
