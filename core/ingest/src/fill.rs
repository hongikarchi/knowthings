//! Gives a database the vectors it lacks without an update: first those another database holds for
//! the same bytes (ADR-019), then the rest from the model.

use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

use anyhow::{Result, ensure};
use common::vectors::BITS_BYTES;
use rusqlite::{Connection, params};

use crate::convert::attach;
use crate::index::{Bits, open, text_key, vectors};

/// `build` holds the database, its cache and the model. `other` is only read.
pub fn fill(build: &Path, other: Option<&Path>) -> Result<()> {
    ensure!(build.join("working.sqlite").try_exists()?, "the folder holds no database");
    let mut db = open(build, false)?;
    if let Some(other) = other {
        take(&mut db, other)?;
    }
    let left: i64 = db.query_row(
        "SELECT (SELECT count(*) FROM passage)-(SELECT count(*) FROM passage_vector)",
        [],
        |r| r.get(0),
    )?;
    eprintln!("{left} passages to embed");
    let start = Instant::now();
    vectors(&mut db, build, &Mutex::new(false), |done| {
        if done % 25_600 == 0 {
            eprintln!("{done} of {left}, {:.0} s", start.elapsed().as_secs_f64());
        }
    })
}

fn take(db: &mut Connection, other: &Path) -> Result<()> {
    const SAME: [&str; 7] = [
        "layout_version", "model_name", "model_version", "vector_dims", "vector_bytes_method", "vector_bits_method",
        "bits_block_passages",
    ];
    let start = Instant::now();
    attach(db, "other", other)?;
    let same: usize = db.query_row(
        &format!("SELECT count(*) FROM main.meta JOIN other.meta USING(key,value) WHERE key IN ('{}')", SAME.join("','")),
        [],
        |r| r.get(0),
    )?;
    ensure!(same == SAME.len(), "the other database has another layout or model");

    let tx = db.transaction()?;
    tx.execute_batch("CREATE TEMP TABLE twin(passage_id INTEGER PRIMARY KEY, other_id INTEGER NOT NULL)")?;
    let mut taken = 0;
    {
        let mut find = tx.prepare(
            "SELECT passage_id FROM local.passage_key k WHERE hash=?
            AND NOT EXISTS (SELECT 1 FROM main.passage_vector v WHERE v.passage_id=k.passage_id)",
        )?;
        let mut save = tx.prepare("INSERT INTO twin VALUES(?,?)")?;
        let mut texts = tx.prepare("SELECT passage_id,text FROM other.passage JOIN other.passage_vector USING(passage_id) ORDER BY 1")?;
        let mut rows = texts.query([])?;
        while let Some(r) = rows.next()? {
            for id in find.query_map([text_key(r.get_ref(1)?.as_str()?)], |r| r.get::<_, i64>(0))? {
                taken += save.execute([id?, r.get(0)?])?;
            }
        }
    }
    if taken == 0 {
        eprintln!("the other database has none of the missing vectors");
        return Ok(());
    }
    // Written again in the order of their ids: rows put between others leave pages half empty, and
    // every PC receives this file.
    tx.execute_batch(
        "CREATE TEMP TABLE whole(passage_id INTEGER PRIMARY KEY, vector BLOB NOT NULL);
        INSERT INTO whole SELECT p.passage_id, coalesce(own.vector, o.vector) FROM main.passage p
            LEFT JOIN main.passage_vector own USING(passage_id) LEFT JOIN twin t USING(passage_id)
            LEFT JOIN other.passage_vector o ON o.passage_id=t.other_id
            WHERE own.passage_id IS NOT NULL OR t.passage_id IS NOT NULL ORDER BY p.passage_id;
        DELETE FROM main.passage_vector;
        INSERT INTO main.passage_vector SELECT passage_id, vector FROM whole ORDER BY passage_id;
        DROP TABLE whole;",
    )?;
    let mut bits = Bits::default();
    {
        let mut block = tx.prepare(
            "SELECT first_passage_id,bits FROM other.passage_bits WHERE first_passage_id<=? ORDER BY 1 DESC LIMIT 1",
        )?;
        let mut twins = tx.prepare("SELECT passage_id,other_id FROM twin ORDER BY other_id")?;
        let mut rows = twins.query([])?;
        let (mut first, mut data): (i64, Vec<u8>) = (0, Vec::new());
        while let Some(r) = rows.next()? {
            let id: i64 = r.get(1)?;
            let at = |first: i64| (id - first) as usize * BITS_BYTES;
            if first == 0 || at(first) + BITS_BYTES > data.len() {
                (first, data) = block.query_row(params![id], |r| Ok((r.get(0)?, r.get(1)?)))?;
            }
            bits.set(&tx, r.get(0)?, &data[at(first)..at(first) + BITS_BYTES])?;
        }
    }
    bits.save(&tx)?;
    tx.execute_batch("DROP TABLE twin")?;
    tx.commit()?;
    db.execute_batch("DETACH DATABASE other")?;
    eprintln!("{taken} vectors taken from the other database, {:.0} s", start.elapsed().as_secs_f64());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// One passage per letter; those with a number have it as their vector and bits.
    fn build(dir: &Path, model: &str, passages: &[(&str, Option<u8>)]) -> Result<()> {
        std::fs::create_dir_all(dir)?;
        let db = open(dir, false)?;
        for key in ["layout_version", "model_name", "vector_dims", "vector_bytes_method", "vector_bits_method", "bits_block_passages"] {
            db.execute("INSERT INTO meta VALUES(?,'2')", [key])?;
        }
        db.execute("INSERT INTO meta VALUES('model_version',?)", [model])?;
        let mut bits = Vec::new();
        for (i, (text, vector)) in passages.iter().enumerate() {
            db.execute("INSERT INTO passage VALUES(?,?)", params![i as i64 + 1, text])?;
            if let Some(v) = vector {
                db.execute("INSERT INTO passage_vector VALUES(?,?)", params![i as i64 + 1, vec![*v]])?;
            }
            bits.extend([vector.unwrap_or(0); BITS_BYTES]);
        }
        db.execute("INSERT INTO passage_bits VALUES(1,?)", [bits])?;
        Ok(())
    }

    #[test]
    fn a_vector_comes_from_the_same_bytes_of_the_same_model() -> Result<()> {
        let scratch = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.scratch");
        std::fs::create_dir_all(&scratch)?;
        let dir = tempfile::tempdir_in(scratch)?;
        let [new, old, foreign] = ["new", "old", "foreign"].map(|n| dir.path().join(n));
        build(&new, "m", &[("a", Some(1)), ("b", None), ("c", None)])?;
        build(&old, "m", &[("c", Some(9)), ("b ", Some(8)), ("a", Some(7)), ("b", Some(6)), ("d", None)])?;
        build(&foreign, "another", &[("b", Some(5)), ("c", Some(5))])?;

        assert!(fill(&new, Some(&foreign.join("working.sqlite"))).is_err());
        // Nothing is left to embed afterwards, so no model is needed.
        fill(&new, Some(&old.join("working.sqlite")))?;
        let db = open(&new, false)?;
        let rows = db
            .prepare("SELECT text,vector FROM passage JOIN passage_vector USING(passage_id) ORDER BY passage_id")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<(String, Vec<u8>)>>>()?;
        assert_eq!(rows, [("a".into(), vec![1]), ("b".into(), vec![6]), ("c".into(), vec![9])]);
        let bits: Vec<u8> = db.query_row("SELECT bits FROM passage_bits", [], |r| r.get(0))?;
        assert_eq!(bits, [[1; BITS_BYTES], [6; BITS_BYTES], [9; BITS_BYTES]].concat());
        Ok(())
    }
}
