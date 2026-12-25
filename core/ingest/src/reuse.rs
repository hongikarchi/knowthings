//! Files with the same content are read once (ADR-016). The record of what was read whole is the
//! keeper's own and is not shipped.
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::Mutex;

use anyhow::Result;
use common::layout::stable_id;
use rusqlite::{Connection, OptionalExtension, params};

use crate::extract::{Document, Output};
use crate::walk::{Entry, Scan};

/// The version of both extractors, their libraries and settings. Raise it when the same file can
/// give a different text.
const READER: i64 = 1;

// Read whatever their path. Whether a picture is read depends on its name (extract/src/document.ts).
const KINDS: [&str; 10] = ["hwp", "hwpx", "pdf", "doc", "docx", "xls", "xlsx", "pptx", "eml", "dwg"];

// The fingerprint changes or goes with its file. A row here counts only while both agree.
const WHOLE: &str = "local.whole w JOIN local.fingerprint f ON f.file_id=w.file_id AND f.hash=w.hash
    JOIN file ON file.file_id=w.file_id WHERE state='read' AND w.reader=?";

pub fn open(db: &mut Connection) -> Result<()> {
    if db.table_exists(Some("local"), "whole")? {
        return Ok(());
    }
    let tx = db.transaction()?;
    // Every earlier fingerprint is of reader 1. Mails left no trace of an unreadable attachment.
    tx.execute_batch(
        "CREATE TABLE local.whole(file_id INTEGER PRIMARY KEY, hash BLOB NOT NULL, reader INTEGER NOT NULL);
        CREATE INDEX local.whole_by_hash ON whole(hash);
        INSERT INTO local.whole SELECT file_id,hash,1 FROM local.fingerprint JOIN file USING(file_id)
        WHERE hash IS NOT NULL AND state='read' AND extension<>'eml'
        AND file_id NOT IN (SELECT file_id FROM partial_file)",
    )?;
    tx.commit()?;
    Ok(())
}

/// Records the content of a file just read, or that it was not read whole.
pub fn note(db: &Connection, file: i64, whole: Option<&[u8]>) -> Result<()> {
    match whole {
        Some(hash) => db
            .prepare_cached("INSERT OR REPLACE INTO local.whole VALUES(?,?,?)")?
            .execute(params![file, hash, READER])?,
        None => db.prepare_cached("DELETE FROM local.whole WHERE file_id=?")?.execute([file])?,
    };
    Ok(())
}

/// The reading of a file with this content, as the extractor would give it again. Only the
/// subquery for the text depends on the layout.
pub fn by_content(db: &Connection, extension: &str, hash: &[u8]) -> Result<Option<Output>> {
    let found = db
        .prepare_cached(&format!("SELECT w.file_id,file.date FROM {WHOLE} AND w.hash=? AND extension=? LIMIT 1"))?
        .query_row(params![READER, hash, extension], |r| Ok((r.get::<_, i64>(0)?, r.get(1)?)))
        .optional()?;
    let Some((file, date)) = found else { return Ok(None) };
    let documents = db
        .prepare_cached(
            "SELECT part,kind,pages,(SELECT group_concat(text,'' ORDER BY start_byte)
            FROM passage JOIN passage_text USING(passage_id) WHERE doc_id=d.doc_id)
            FROM document d WHERE file_id=?",
        )?
        .query_map([file], |r| {
            Ok(Document { name: r.get(0)?, kind: r.get(1)?, pages: r.get(2)?, text: r.get(3)?, flags: vec![] })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(Some(Output::copy(hash.to_vec(), date, documents)))
}

pub type Key = (String, u64);

/// Files that differ in this cannot be copies of each other.
pub fn key(path: &str, e: &Entry) -> Key {
    (Path::new(path).extension().unwrap_or_default().to_string_lossy().to_lowercase(), e.size)
}

/// The contents read whole so far that a file to read could repeat.
#[derive(Default)]
pub struct Known(Mutex<HashMap<Key, HashSet<Vec<u8>>>>);

impl Known {
    /// The files to read are left out: their texts are about to be replaced.
    pub fn load(db: &Connection, scan: &Scan, to_read: &[String]) -> Result<Self> {
        let mut known: HashMap<_, _> = to_read.iter().map(|p| (key(p, &scan.files[p]), HashSet::new())).collect();
        let replaced: HashSet<_> = to_read.iter().map(|p| stable_id(p)).collect();
        let mut stmt = db.prepare(&format!("SELECT w.file_id,extension,size_bytes,w.hash FROM {WHOLE}"))?;
        let mut rows = stmt.query([READER])?;
        while let Some(r) = rows.next()? {
            if let Some(hashes) = known.get_mut(&(r.get(1)?, r.get(2)?))
                && !replaced.contains(&r.get(0)?)
            {
                hashes.insert(r.get(3)?);
            }
        }
        Ok(Self(Mutex::new(known)))
    }

    pub fn add(&self, key: Key, hash: Vec<u8>) {
        self.0.lock().unwrap().entry(key).or_default().insert(hash);
    }

    /// The hash of a file whose content was read before. Only a file of a known type and size is
    /// opened. One that cannot be hashed goes to the extractor like any other.
    pub fn content(&self, scan: &Scan, path: &str, gate: &Mutex<bool>) -> Option<Vec<u8>> {
        let key = key(path, scan.files.get(path)?);
        if !KINDS.contains(&key.0.as_str()) || self.0.lock().unwrap().get(&key)?.is_empty() {
            return None;
        }
        let hash = crate::delta::digest(&scan.original(path), gate).ok()?;
        self.0.lock().unwrap()[&key].contains(&hash).then_some(hash)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{delta, extract, index, walk};
    use std::fs;
    use std::time::Duration;

    // One made-up file with a text in two passages.
    fn store(db: &Connection, scan: &Scan, path: &str, text: [&str; 2]) -> Result<Vec<u8>> {
        let (id, e) = (stable_id(path), &scan.files[path]);
        let hash = delta::digest(&scan.original(path), &Mutex::new(false))?;
        db.execute(
            "INSERT INTO file(file_id,path,folder,name,extension,size_bytes,modified_at,state,date,date_precision)
            VALUES(?1,?2,'archive',?2,?3,?4,?5,'read','2026-01-02','day')",
            params![id, path, key(path, e).0, e.size, e.modified],
        )?;
        db.execute("INSERT INTO local.fingerprint VALUES(?,?)", params![id, hash])?;
        db.execute(
            "INSERT INTO document(doc_id,file_id,kind,pages,char_count,byte_count,copy_group) VALUES(?1,?1,'pdf',3,1,1,?1)",
            [id],
        )?;
        let mut start = 0;
        for part in text {
            let next: i64 = db.query_row("SELECT coalesce(max(passage_id),0)+1 FROM passage", [], |r| r.get(0))?;
            db.execute(
                "INSERT INTO passage(passage_id,doc_id,start_byte,byte_length) VALUES(?,?,?,?)",
                params![next, id, start, part.len()],
            )?;
            db.execute("INSERT INTO passage_text(passage_id,text) VALUES(?,?)", params![next, part])?;
            start += part.len();
        }
        Ok(hash)
    }

    #[test]
    fn only_a_whole_reading_of_the_same_bytes_is_taken_over() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        fs::create_dir(&archive)?;
        for (name, bytes) in [
            ("read.pdf", "same bytes"), ("copy.PDF", "same bytes"), ("impostor.pdf", "SAME bytes"),
            ("other.hwp", "same bytes"), ("longer.pdf", "same bytes and more"),
        ] {
            fs::write(archive.join(name), bytes)?;
        }
        let gate = Mutex::new(false);
        let scan = walk::scan(std::slice::from_ref(&archive), &gate)?;
        let mut db = index::open(dir.path(), false)?;
        let read = "archive/read.pdf";
        let hash = store(&db, &scan, read, ["첫 문단\n", "둘째 문단 "])?;
        open(&mut db)?;
        open(&mut db)?;

        let out = by_content(&db, "pdf", &hash)?.unwrap();
        assert_eq!(out.date.as_deref(), Some("2026-01-02"));
        assert_eq!(out.documents.len(), 1);
        assert_eq!(out.documents[0].text, "첫 문단\n둘째 문단 ");
        assert_eq!((out.documents[0].name.as_deref(), out.documents[0].pages), (None, Some(3)));
        assert!(by_content(&db, "hwp", &hash)?.is_none());

        let to_read: Vec<_> = scan.files.keys().filter(|p| *p != read).cloned().collect();
        let copies = |db: &Connection, to_read: &[String]| -> Result<Vec<String>> {
            let known = Known::load(db, &scan, to_read)?;
            Ok(to_read.iter().filter(|p| known.content(&scan, p, &gate).is_some()).cloned().collect())
        };
        assert_eq!(copies(&db, &to_read)?, ["archive/copy.PDF"]);
        // A file that is read again itself cannot be the source.
        assert!(copies(&db, &[read.into(), "archive/copy.PDF".into()])?.is_empty());

        let id = stable_id(read);
        for undo in [
            "UPDATE local.whole SET reader=reader+1",
            "UPDATE local.fingerprint SET hash=x'00'",
            // A file marked to be read again.
            "DELETE FROM local.fingerprint",
            "UPDATE file SET state='not_read',reason='error'",
        ] {
            let tx = db.unchecked_transaction()?;
            tx.execute_batch(undo)?;
            assert!(copies(&db, &to_read)?.is_empty(), "{undo}");
            assert!(by_content(&db, "pdf", &hash)?.is_none(), "{undo}");
            tx.rollback()?;
        }
        note(&db, id, None)?;
        assert!(copies(&db, &to_read)?.is_empty());
        note(&db, id, Some(&hash))?;
        assert_eq!(copies(&db, &to_read)?.len(), 1);

        // A picture's name decides whether it is read.
        for name in ["scan.jpg", "view.jpg"] {
            fs::write(archive.join(name), "picture")?;
        }
        let scan = walk::scan(std::slice::from_ref(&archive), &gate)?;
        let hash = store(&db, &scan, "archive/scan.jpg", ["a", "b"])?;
        note(&db, stable_id("archive/scan.jpg"), Some(&hash))?;
        let view = "archive/view.jpg";
        assert!(Known::load(&db, &scan, &[view.into()])?.content(&scan, view, &gate).is_none());
        Ok(())
    }

    #[test]
    fn earlier_failed_or_partial_readings_and_mails_are_not_sources() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        fs::create_dir(&archive)?;
        for name in ["whole.pdf", "partial.pdf", "failed.pdf", "mail.eml"] {
            fs::write(archive.join(name), name)?;
        }
        let scan = walk::scan(std::slice::from_ref(&archive), &Mutex::new(false))?;
        let mut db = index::open(dir.path(), false)?;
        for path in scan.files.keys() {
            store(&db, &scan, path, ["a", "b"])?;
        }
        db.execute("INSERT INTO partial_file VALUES(?)", [stable_id("archive/partial.pdf")])?;
        db.execute("UPDATE file SET state='not_read',reason='error' WHERE name='archive/failed.pdf'", [])?;
        open(&mut db)?;
        let sources: Vec<i64> =
            db.prepare("SELECT file_id FROM local.whole")?.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        assert_eq!(sources, [stable_id("archive/whole.pdf")]);
        Ok(())
    }

    #[test]
    fn a_copy_skips_the_extractor_and_does_not_vouch_for_it() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        fs::create_dir(&archive)?;
        // Alternate files the extractor dies on with copies of a known content.
        let mut paths = vec![];
        for n in 10..50 {
            let name = if n % 2 == 0 { format!("{n}.hwp") } else { format!("{n}.pdf") };
            fs::write(archive.join(&name), "content")?;
            paths.push(format!("archive/{name}"));
        }
        let script = dir.path().join("test.mjs");
        fs::write(&script, "
            import {createInterface} from 'node:readline';
            for await (const line of createInterface({input:process.stdin})) {
              const {id,path}=JSON.parse(line);
              if (!path.endsWith('.dwg')) process.exit(1);
              console.log(JSON.stringify({id,state:'not_read',reason:'empty',documents:[]}));
            }")?;
        let gate = Mutex::new(false);
        let scan = walk::scan(std::slice::from_ref(&archive), &gate)?;
        let known = Known::default();
        let copy = "archive/11.pdf";
        known.add(key(copy, &scan.files[copy]), delta::digest(&scan.original(copy), &gate)?);
        let mut seen = vec![];
        let result = extract::run_workers(
            &scan, paths, &script, &gate, &known, Duration::from_secs(30), || u64::MAX,
            |path, out| {
                assert!(out.hash.is_some());
                seen.push(path);
                Ok(())
            },
        );
        // Twenty files without a reply in a row, whatever copies came between them.
        assert!(result.unwrap_err().downcast_ref::<extract::Broken>().is_some());
        assert!(!seen.is_empty() && seen.iter().all(|p| p.ends_with(".pdf")));
        Ok(())
    }
}
