//! Where the search takes the archive's data from (ADR-020). Here the working database answers.
//! Passages are numbered from 0, which is `passage_id` - 1.

use std::path::Path;
use std::sync::Mutex;

use anyhow::{Context, Result, bail};
use common::layout::LAYOUT_VERSION;
use common::vectors::{BITS_BYTES, bits_agreement, cosine_bytes, to_bits};
use rayon::prelude::*;
use rusqlite::{Connection, OpenFlags, OptionalExtension};

use crate::settings::Settings;

/// What the search asks for. One value stands for one version of the data, from start to end.
pub trait Store: Send {
    /// Projects, files and documents, under the names of `contracts/database.sql`.
    fn catalogue(&self) -> &Connection;

    fn passage_text(&self, passage_id: i64) -> Result<String>;

    /// The whole text of a document: its passages in order.
    fn document_text(&self, doc_id: i64) -> Result<String>;

    /// Where a document first holds a passage, in bytes of its text.
    fn start_byte(&self, doc_id: i64, passage_id: i64) -> Result<usize>;

    /// What the search keeps in memory. Asked for once, before anything below.
    fn outline(&mut self) -> Result<Outline>;

    /// Where each word stands.
    fn find(&self, words: &[Word]) -> Result<Vec<Found>>;

    /// The passages nearest to the question, best first, with their cosine. `places` says how many
    /// documents hold each passage; one that no document holds is left out.
    fn nearest(&self, question: &[f32], places: &[u32], settings: &Settings) -> Result<Vec<(f64, u32)>>;

    /// The question's cosine with each of the passages.
    fn cosines(&self, question: &[f32], passages: &[u32]) -> Result<Vec<f64>>;
}

pub struct Outline {
    /// By document id.
    pub docs: Vec<Doc>,
    /// The passages of each text, in order.
    pub passages: Lists,
    /// The words of each passage, and those of each document's name, folder and first line.
    pub passage_words: Vec<u32>,
    pub document_words: Vec<u32>,
}

pub struct Doc {
    pub doc_id: i64,
    pub project_id: Option<i64>,
    /// 0 when the date is not known.
    pub year: i32,
    pub copy_group: i64,
    /// Its row in `Outline::passages`.
    pub text: usize,
}

/// A word of the question: its form, whether it is looked up among the bigrams, and whether the
/// retry added it (documents only, at a lower weight).
pub struct Word<'a> {
    pub form: &'a str,
    pub bigram: bool,
    pub extra: bool,
}

/// How often a word stands in each passage and, but for a bigram, in each document's name, folder
/// and first line. Both in the order of their ids.
#[derive(Default)]
pub struct Found {
    pub passages: Vec<(u32, u32)>,
    pub documents: Vec<(i64, [u32; 3])>,
}

/// Rows of numbers of different lengths, kept end to end.
#[derive(Default)]
pub struct Lists {
    ends: Vec<u32>,
    items: Vec<u32>,
}

impl Lists {
    /// `pairs` gives (row, item); items keep their order within a row.
    pub fn new(rows: usize, pairs: impl Iterator<Item = (u32, u32)> + Clone) -> Lists {
        let mut at = vec![0u32; rows + 1];
        for (r, _) in pairs.clone() {
            at[r as usize + 1] += 1;
        }
        for r in 0..rows {
            at[r + 1] += at[r];
        }
        let mut items = vec![0; at[rows] as usize];
        for (r, x) in pairs {
            items[at[r as usize] as usize] = x;
            at[r as usize] += 1;
        }
        at.pop();
        Lists { ends: at, items }
    }

    pub fn row(&self, r: usize) -> &[u32] {
        let start = if r == 0 { 0 } else { self.ends[r - 1] };
        &self.items[start as usize..self.ends[r] as usize]
    }

    pub fn rows(&self) -> usize {
        self.ends.len()
    }

    /// The same pairs the other way round, for items below `rows`.
    pub fn turned(&self, rows: usize) -> Lists {
        Lists::new(rows, (0..self.rows()).flat_map(|r| self.row(r).iter().map(move |&x| (x, r as u32))))
    }
}

/// The keeper's database, `contracts/database.sql`.
pub struct WorkingDatabase {
    db: Connection,
    /// One more connection per worker thread, for reads that run side by side.
    pool: Vec<Mutex<Connection>>,
    bits: Vec<u8>,
}

fn connect(file: &Path) -> Result<Connection> {
    Ok(Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY)?)
}

impl WorkingDatabase {
    pub fn open(file: &Path) -> Result<WorkingDatabase> {
        WorkingDatabase::new(connect(file)?)
    }

    pub fn new(db: Connection) -> Result<WorkingDatabase> {
        let layout: Option<String> =
            db.query_row("SELECT value FROM meta WHERE key = 'layout_version'", [], |r| r.get(0)).optional()?;
        if layout.as_deref() != Some(LAYOUT_VERSION) {
            bail!("database layout {layout:?} is not {LAYOUT_VERSION}");
        }
        Ok(WorkingDatabase { db, pool: Vec::new(), bits: Vec::new() })
    }
}

impl Store for WorkingDatabase {
    fn catalogue(&self) -> &Connection {
        &self.db
    }

    fn passage_text(&self, passage_id: i64) -> Result<String> {
        Ok(self.db.prepare_cached("SELECT text FROM passage WHERE passage_id = ?1")?.query_row([passage_id], |r| r.get(0))?)
    }

    fn document_text(&self, doc_id: i64) -> Result<String> {
        self.db
            .query_row(
                "SELECT (SELECT coalesce(group_concat(p.text, '' ORDER BY start_byte), '')
                 FROM passage_place JOIN passage p USING (passage_id) WHERE text_id = d.text_id)
                 FROM document d WHERE d.doc_id = ?1",
                [doc_id],
                |r| r.get(0),
            )
            .optional()?
            .context("not_found")
    }

    fn start_byte(&self, doc_id: i64, passage_id: i64) -> Result<usize> {
        Ok(self
            .db
            .prepare_cached(
                "SELECT min(start_byte) FROM passage_place
                 WHERE passage_id = ?2 AND text_id = (SELECT text_id FROM document WHERE doc_id = ?1)",
            )?
            .query_row([doc_id, passage_id], |r| r.get(0))?)
    }

    fn outline(&mut self) -> Result<Outline> {
        let db = &self.db;
        // texts and the passages they hold
        let places: Vec<(i64, u32)> = db
            .prepare("SELECT text_id, passage_id - 1 FROM passage_place ORDER BY text_id, start_byte")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let count: usize = db.query_row("SELECT coalesce(max(passage_id), 0) FROM passage", [], |r| r.get(0))?;
        let text_ids: Vec<i64> = places.chunk_by(|a, b| a.0 == b.0).map(|c| c[0].0).collect();
        let pairs = places
            .chunk_by(|a, b| a.0 == b.0)
            .enumerate()
            .flat_map(|(t, c)| c.iter().map(move |&(_, p)| (t as u32, p)));
        let passages = Lists::new(text_ids.len(), pairs);
        drop(places);

        // documents with a text
        let mut docs: Vec<Doc> = Vec::new();
        {
            let mut st = db.prepare("SELECT doc_id, project_id, date, copy_group, text_id FROM document ORDER BY doc_id")?;
            let mut rows = st.query([])?;
            while let Some(r) = rows.next()? {
                let Ok(text) = text_ids.binary_search(&r.get(4)?) else { continue };
                let date: Option<String> = r.get(2)?;
                docs.push(Doc {
                    doc_id: r.get(0)?,
                    project_id: r.get(1)?,
                    year: date.as_deref().and_then(|d| d.get(..4)).and_then(|y| y.parse().ok()).unwrap_or(0),
                    copy_group: r.get(3)?,
                    text,
                });
            }
        }
        let mut passage_words = vec![0u32; count];
        each_length(db, "passage_index", |id, n| passage_words[id as usize - 1] = n)?;
        let mut document_words = vec![0u32; docs.len()];
        each_length(db, "document_index", |id, n| {
            if let Ok(i) = docs.binary_search_by_key(&id, |d| d.doc_id) {
                document_words[i] = n;
            }
        })?;

        self.bits = vec![0u8; count * BITS_BYTES];
        let mut st = db.prepare("SELECT first_passage_id, bits FROM passage_bits")?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let first: i64 = r.get(0)?;
            let b = r.get_ref(1)?.as_blob()?;
            let at = (first - 1) as usize * BITS_BYTES;
            let end = (at + b.len()).min(self.bits.len());
            self.bits[at..end].copy_from_slice(&b[..end - at]);
        }
        self.pool = (0..rayon::current_num_threads())
            .map(|_| -> Result<_> {
                let db = connect(Path::new(db.path().context("no database file")?))?;
                db.execute_batch(
                    "CREATE VIRTUAL TABLE temp.passage_words USING fts5vocab(main, passage_index, instance);
                     CREATE VIRTUAL TABLE temp.document_words USING fts5vocab(main, document_index, instance);",
                )?;
                Ok(Mutex::new(db))
            })
            .collect::<Result<_>>()?;
        Ok(Outline { docs, passages, passage_words, document_words })
    }

    fn find(&self, words: &[Word]) -> Result<Vec<Found>> {
        let pool = &self.pool;
        words
            .par_iter()
            .map(|word| -> Result<Found> {
                let db = pool[rayon::current_thread_index().unwrap_or(0)].lock().unwrap();
                let mut found = Found::default();
                let column = if word.bigram { "body_bigrams" } else { "body" };
                each_word(&db, "passage_words", word.form, |id, c| {
                    if c == column {
                        count_in(&mut found.passages, id as u32 - 1, |n| *n += 1);
                    }
                })?;
                if !word.bigram {
                    each_word(&db, "document_words", word.form, |id, c| {
                        let column = match c {
                            "file_name" => 0,
                            "folder_path" => 1,
                            _ => 2,
                        };
                        count_in(&mut found.documents, id, |n| n[column] += 1);
                    })?;
                }
                Ok(found)
            })
            .collect()
    }

    fn nearest(&self, question: &[f32], places: &[u32], settings: &Settings) -> Result<Vec<(f64, u32)>> {
        let bits = to_bits(question);
        let mut agree: Vec<(u32, u32)> = self
            .bits
            .par_chunks_exact(BITS_BYTES)
            .zip(places)
            .enumerate()
            .filter(|(_, (_, places))| **places > 0)
            .map(|(p, (b, _))| (bits_agreement(&bits, b), p as u32))
            .collect();
        keep_first(&mut agree, settings.bits_candidates, |a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
        let near: Vec<u32> = agree.into_iter().map(|(_, p)| p).collect();
        let mut cos: Vec<(f64, u32)> = self.cosines(question, &near)?.into_iter().zip(near).collect();
        cos.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        cos.truncate(settings.meaning_passages);
        Ok(cos)
    }

    fn cosines(&self, question: &[f32], passages: &[u32]) -> Result<Vec<f64>> {
        let pool = &self.pool;
        let parts: Vec<Vec<f64>> = passages
            .par_chunks(128)
            .map(|chunk| -> Result<Vec<f64>> {
                let db = pool[rayon::current_thread_index().unwrap_or(0)].lock().unwrap();
                let mut st = db.prepare_cached("SELECT vector FROM passage_vector WHERE passage_id = ?1")?;
                chunk
                    .iter()
                    .map(|&p| Ok(st.query_row([p as i64 + 1], |r| Ok(cosine_bytes(question, r.get_ref(0)?.as_blob()?) as f64))?))
                    .collect()
            })
            .collect::<Result<_>>()?;
        Ok(parts.concat())
    }
}

/// Counts one more at `id`, which is the last one counted or a new one after it.
fn count_in<I: PartialEq, N: Default>(counts: &mut Vec<(I, N)>, id: I, add: impl FnOnce(&mut N)) {
    if counts.last().is_none_or(|last| last.0 != id) {
        counts.push((id, N::default()));
    }
    add(&mut counts.last_mut().unwrap().1);
}

/// Every place of a word in a word index: row id and column, in row order.
pub(crate) fn each_word(db: &Connection, table: &str, word: &str, mut take: impl FnMut(i64, &str)) -> Result<()> {
    let mut st = db.prepare_cached(&format!("SELECT doc, col FROM temp.{table} WHERE term = ?1"))?;
    let mut rows = st.query([word])?;
    while let Some(r) = rows.next()? {
        take(r.get(0)?, r.get_ref(1)?.as_str()?);
    }
    Ok(())
}

/// The words of every row of a word index, all columns together.
pub(crate) fn each_length(db: &Connection, index: &str, mut take: impl FnMut(i64, u32)) -> Result<()> {
    let mut st = db.prepare(&format!("SELECT id, sz FROM {index}_docsize"))?;
    let mut rows = st.query([])?;
    while let Some(r) = rows.next()? {
        // one SQLite varint per column: seven bits a byte, high bit set on all but the last
        let (mut sum, mut n) = (0, 0u32);
        for &b in r.get_ref(1)?.as_blob()? {
            n = n << 7 | (b & 0x7f) as u32;
            if b < 0x80 {
                sum += n;
                n = 0;
            }
        }
        take(r.get(0)?, sum);
    }
    Ok(())
}

/// Keeps the first `k` in the given order, themselves in no order.
pub fn keep_first<T>(v: &mut Vec<T>, k: usize, order: impl FnMut(&T, &T) -> std::cmp::Ordering) {
    if k < v.len() {
        v.select_nth_unstable_by(k, order);
        v.truncate(k);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_keep_rows_and_order() {
        let l = Lists::new(3, [(2, 7), (0, 5), (2, 6)].into_iter());
        assert_eq!((l.row(0), l.row(1), l.row(2)), (&[5][..], &[][..], &[7, 6][..]));
    }
}
