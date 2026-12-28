//! What the maker reads of the working database, and the checks of it that the parts rest on.

use std::collections::HashMap;
use std::ops::Range;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail, ensure};
use common::layout::LAYOUT_VERSION;
use common::lists::Lists;
use rayon::prelude::*;
use rusqlite::{Connection, OpenFlags};

use crate::version::{Hash, hash};

/// Rows of the database that one thread reads at a time.
const STRETCH: i64 = 8192;

pub struct Source {
    pub file: PathBuf,
    pub meta: HashMap<String, String>,
    /// By id.
    pub passages: Vec<Passage>,
    /// The passages of each text by their place in `passages`, the texts by id.
    pub texts: Lists,
    /// By id.
    pub documents: Vec<Document>,
}

pub struct Passage {
    pub id: i64,
    pub bytes: u16,
    pub hash: Hash,
}

pub struct Document {
    pub id: i64,
    pub project: Option<i64>,
    pub year: u32,
    pub copy_group: i64,
    /// Its place in `texts`.
    pub text: u32,
}

/// The path of a file that holds the passage.
fn file_of(db: &Connection, passage: i64) -> Result<String> {
    let sql = "SELECT path FROM passage_place JOIN document USING (text_id) JOIN file USING (file_id) WHERE passage_id = ?1 LIMIT 1";
    Ok(db.query_row(sql, [passage], |r| r.get(0))?)
}

impl Source {
    pub fn open(file: &Path) -> Result<Source> {
        let mut source =
            Source { file: file.into(), meta: HashMap::new(), passages: Vec::new(), texts: Lists::default(), documents: Vec::new() };
        let db = source.connect()?;
        source.meta = db
            .prepare("SELECT key, value FROM meta")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        ensure!(source.fact("layout_version")? == LAYOUT_VERSION, "not a database of layout {LAYOUT_VERSION}");
        source.passages = source.stretches("passage", "passage_id", |db, ids| {
            db.prepare_cached("SELECT passage_id, text FROM passage WHERE passage_id >= ?1 AND passage_id < ?2")?
                .query_and_then([ids.start, ids.end], |r| {
                    let text = r.get_ref(1)?.as_bytes()?;
                    let id = r.get(0)?;
                    let bytes = u16::try_from(text.len()).or_else(|_| {
                        let file = file_of(db, id)?;
                        bail!("a passage of {file} is too long for the parts: {} bytes", text.len())
                    })?;
                    Ok(Passage { id, bytes, hash: hash(text) })
                })?
                .collect()
        })?;
        let text_ids = source.read_texts()?;
        source.documents = db
            .prepare("SELECT doc_id, project_id, date, copy_group, text_id FROM document ORDER BY doc_id")?
            .query_and_then([], |r| {
                let date: Option<String> = r.get(2)?;
                Ok(Document {
                    id: r.get(0)?,
                    project: r.get(1)?,
                    year: date.as_deref().and_then(|d| d.get(..4)?.parse().ok()).unwrap_or(0),
                    copy_group: r.get(3)?,
                    text: text_ids.binary_search(&r.get(4)?).ok().context("a document has no text")? as u32,
                })
            })?
            .collect::<Result<_>>()?;
        Ok(source)
    }

    /// Reads the places and checks that the passages of every text fill it without gap or overlap.
    fn read_texts(&mut self) -> Result<Vec<i64>> {
        type Text = (i64, Vec<u32>);
        let texts: Vec<Text> = self.stretches("document_text", "text_id", |db, ids| {
            let mut lengths = db.prepare_cached("SELECT text_id, byte_count FROM document_text WHERE text_id >= ?1 AND text_id < ?2 ORDER BY 1")?;
            let mut places = db.prepare_cached(
                "SELECT text_id, start_byte, passage_id FROM passage_place WHERE text_id >= ?1 AND text_id < ?2 ORDER BY 1, 2",
            )?;
            let (mut places, mut next) = (places.query([ids.start, ids.end])?, None);
            let mut out: Vec<Text> = Vec::new();
            let mut lengths = lengths.query([ids.start, ids.end])?;
            while let Some(r) = lengths.next()? {
                let (id, length): (i64, i64) = (r.get(0)?, r.get(1)?);
                let (mut at, mut row) = (0, Vec::new());
                loop {
                    if next.is_none() {
                        next = places.next()?.map(<(i64, i64, i64)>::try_from).transpose()?;
                    }
                    let Some((_, start, passage)) = next.filter(|(text, ..)| *text == id) else { break };
                    ensure!(start == at, "text {id} has a gap or an overlap at byte {at}");
                    let p = self.place(passage).with_context(|| format!("text {id} names a passage that is not there"))?;
                    at += self.passages[p].bytes as i64;
                    row.push(p as u32);
                    next = None;
                }
                ensure!(at == length, "text {id} has {length} bytes, its passages {at}");
                out.push((id, row));
            }
            ensure!(next.is_none() && places.next()?.is_none(), "a place belongs to no text");
            Ok(out)
        })?;
        texts.iter().for_each(|(_, row)| self.texts.push(row.iter().copied()));
        Ok(texts.into_iter().map(|t| t.0).collect())
    }

    /// The place of a passage in `passages`.
    pub fn place(&self, id: i64) -> Option<usize> {
        self.passages.binary_search_by_key(&id, |p| p.id).ok()
    }

    pub fn fact(&self, key: &str) -> Result<&str> {
        self.meta.get(key).map(String::as_str).with_context(|| format!("the database has no {key}"))
    }

    pub fn connect(&self) -> Result<Connection> {
        Ok(Connection::open_with_flags(&self.file, OpenFlags::SQLITE_OPEN_READ_ONLY)?)
    }

    /// Reads a table side by side in stretches of its key, and puts the rows together in order.
    fn stretches<T: Send>(&self, table: &str, key: &str, read: impl Fn(&Connection, Range<i64>) -> Result<Vec<T>> + Sync) -> Result<Vec<T>> {
        let sql = format!("SELECT coalesce(min({key}), 0), coalesce(max({key}), -1) FROM {table}");
        let (first, last): (i64, i64) = self.connect()?.query_row(&sql, [], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let starts: Vec<i64> = (first..=last).step_by(STRETCH as usize).collect();
        let rows: Vec<Vec<T>> = starts
            .into_par_iter()
            .map_init(|| self.connect(), |db, from| read(db.as_ref().map_err(|e| anyhow::anyhow!("{e:#}"))?, from..from + STRETCH))
            .collect::<Result<_>>()?;
        Ok(rows.into_iter().flatten().collect())
    }

    /// Reads one value of each of the passages, side by side: `column` of `table`.
    pub fn values<T: Send>(&self, table: &str, column: &str, ids: &[i64], read: impl Fn(usize, &[u8]) -> Result<T> + Sync) -> Result<Vec<T>> {
        let sql = format!("SELECT {column} FROM {table} WHERE passage_id = ?1");
        let rows: Vec<Vec<T>> = ids
            .par_chunks(1024)
            .enumerate()
            .map_init(
                || self.connect(),
                |db, (chunk, ids)| {
                    let mut st = db.as_ref().map_err(|e| anyhow::anyhow!("{e:#}"))?.prepare_cached(&sql)?;
                    let one = |(i, id): (usize, &i64)| -> Result<T> {
                        let mut rows = st.query([id])?;
                        let row = rows.next()?.with_context(|| format!("a passage has no {column}"))?;
                        read(chunk * 1024 + i, row.get_ref(0)?.as_bytes()?)
                    };
                    ids.iter().enumerate().map(one).collect::<Result<_>>()
                },
            )
            .collect::<Result<_>>()?;
        Ok(rows.into_iter().flatten().collect())
    }
}
