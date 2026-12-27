//! Where the search takes the archive's data from (ADR-020): the packed parts (`packed.rs`), or the
//! working database here.

use std::cmp::Reverse;
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};

use anyhow::{Context, Result, bail};
use common::layout::{LAYOUT_VERSION, each_length, normalize_alias};
use common::lists::Lists;
use common::vectors::{BITS_BYTES, bits_agreement, cosine_bytes, to_bits};
use parts::codes::keep_nearest;
use parts::first::{Documents, First};
use rayon::prelude::*;
use rusqlite::{Connection, OpenFlags, OptionalExtension};

use crate::settings::Settings;

/// What the search asks for. One value stands for one version of the data, from start to end.
/// Passages, texts, documents and projects go by their numbers in it.
pub trait Store: Send {
    /// What the search keeps in memory. Asked for once, before anything below.
    fn outline(&mut self) -> Result<Outline>;

    /// Where each word stands.
    fn find(&self, words: &[Word]) -> Result<Vec<Found>>;

    /// The passages nearest to the question. `places` says how many documents hold each passage; one
    /// that no document holds is left out.
    fn nearest(&self, question: &[f32], places: &[u32], settings: &Settings) -> Result<Nearest>;

    /// The question's cosine with each of the passages.
    fn cosines(&self, question: &[f32], passages: &[u32]) -> Result<Vec<f64>>;

    fn texts(&self, passages: &[u32]) -> Result<Vec<String>>;

    fn names(&self, documents: &[u32]) -> Result<Vec<Name>>;

    /// The basic facts of a project, one a line.
    fn facts(&self, project: u32) -> Result<String>;
}

pub struct Outline {
    pub first: Arc<First>,
    /// By project id.
    pub projects: Vec<Project>,
    /// The version of the analyzer that cut the words.
    pub analyzer: String,
    pub read_up_to: String,
}

pub struct Project {
    /// From 1, as documents name it.
    pub number: u32,
    pub id: i64,
    /// The name, and then others that people use.
    pub names: Vec<String>,
}

impl Project {
    /// The first name that a question holds decides, so their order has to be the same everywhere.
    pub(crate) fn new(number: u32, id: i64, name: String, mut others: Vec<String>) -> Project {
        others.sort_by_cached_key(|a| normalize_alias(a));
        others.insert(0, name);
        Project { number, id, names: others }
    }
}

/// What stands in the line in front of a document's passages.
pub struct Name {
    pub doc_id: i64,
    pub file: String,
    pub date: Option<String>,
}

/// A word of the question: its form, whether it is looked up among the bigrams, and whether the
/// retry added it (documents only, at a lower weight).
pub struct Word<'a> {
    pub form: &'a str,
    pub bigram: bool,
    pub extra: bool,
}

/// How often a word stands in each passage and, but for a bigram, in each document's name, folder
/// and first line.
#[derive(Default)]
pub struct Found {
    /// In ascending order, each passage once.
    pub passages: Vec<(u32, u32)>,
    /// Document, column (0 name, 1 folder, 2 first line) and count.
    pub documents: Vec<(u32, u8, u32)>,
}

/// Cosines with the question: none before the meaning model is there.
#[derive(Default)]
pub struct Nearest {
    /// The nearest, in no order.
    pub best: Vec<(f64, u32)>,
    /// All that were read, while a PC has the vectors of only some passages. The others are not
    /// known, and `cosines` cannot be asked.
    pub known: Option<HashMap<u32, f64>>,
}

/// The keeper's database, `contracts/database.sql`. A passage is numbered by its id, from 0, a
/// document and a project by its place in the order of the ids.
pub struct WorkingDatabase {
    db: Connection,
    /// One more connection per worker thread, for reads that run side by side.
    pool: Vec<Mutex<Connection>>,
    bits: Vec<u8>,
    documents: Vec<i64>,
    projects: Vec<i64>,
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
        Ok(WorkingDatabase { db, pool: Vec::new(), bits: Vec::new(), documents: Vec::new(), projects: Vec::new() })
    }

    /// Projects, files and documents, under the names of `contracts/database.sql`.
    pub fn catalogue(&self) -> &Connection {
        &self.db
    }

    pub fn passage_text(&self, passage_id: i64) -> Result<String> {
        Ok(self.db.prepare_cached("SELECT text FROM passage WHERE passage_id = ?1")?.query_row([passage_id], |r| r.get(0))?)
    }

    /// The whole text of a document: its passages in order.
    pub fn document_text(&self, doc_id: i64) -> Result<String> {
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

    /// Where a document first holds a passage, in bytes of its text.
    pub fn start_byte(&self, doc_id: i64, passage_id: i64) -> Result<usize> {
        Ok(self
            .db
            .prepare_cached(
                "SELECT min(start_byte) FROM passage_place
                 WHERE passage_id = ?2 AND text_id = (SELECT text_id FROM document WHERE doc_id = ?1)",
            )?
            .query_row([doc_id, passage_id], |r| r.get(0))?)
    }
}

impl Store for WorkingDatabase {
    fn outline(&mut self) -> Result<Outline> {
        let db = &self.db;
        let fact = |key: &str| -> Result<String> {
            Ok(db.query_row("SELECT value FROM meta WHERE key = ?1", [key], |r| r.get(0)).optional()?.unwrap_or_default())
        };
        let mut projects = Vec::new();
        let mut names = db.prepare("SELECT project_id, name FROM project ORDER BY project_id")?;
        let mut aliases = db.prepare("SELECT alias_written FROM project_alias WHERE project_id = ?1 AND source = 'names_v1'")?;
        for (number, row) in (1..).zip(names.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?) {
            let (id, name) = row?;
            let others = aliases.query_map([id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
            projects.push(Project::new(number, id, name, others));
        }
        self.projects = projects.iter().map(|p| p.id).collect();

        // texts and the passages they hold
        let places: Vec<(i64, u32)> = db
            .prepare("SELECT text_id, passage_id - 1 FROM passage_place ORDER BY text_id, start_byte")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let count: usize = db.query_row("SELECT coalesce(max(passage_id), 0) FROM passage", [], |r| r.get(0))?;
        let (mut text_ids, mut texts) = (Vec::new(), Lists::default());
        for text in places.chunk_by(|a, b| a.0 == b.0) {
            text_ids.push(text[0].0);
            texts.push(text.iter().map(|t| t.1));
        }

        // documents with a text
        let (mut documents, mut groups) = (Documents::default(), Vec::new());
        self.documents.clear();
        {
            let mut st = db.prepare("SELECT doc_id, project_id, date, copy_group, text_id FROM document ORDER BY doc_id")?;
            let mut rows = st.query([])?;
            while let Some(r) = rows.next()? {
                let Ok(text) = text_ids.binary_search(&r.get(4)?) else { continue };
                let (id, project, date): (i64, Option<i64>, Option<String>) = (r.get(0)?, r.get(1)?, r.get(2)?);
                documents.text.push(text as u32);
                documents.project.push(project.and_then(|p| self.projects.binary_search(&p).ok()).map_or(0, |p| p as u32 + 1));
                documents.year.push(date.as_deref().and_then(|d| d.get(..4)).and_then(|y| y.parse().ok()).unwrap_or(0));
                documents.order.push((id >> 37) as u16);
                documents.live.push(true);
                groups.push(r.get::<_, i64>(3)?);
                self.documents.push(id);
            }
        }
        let mut leaders = HashMap::new();
        documents.copy = groups.iter().zip(0..).map(|(group, d)| *leaders.entry(group).or_insert(d)).collect();
        let (mut words, mut names_words) = (vec![0u16; count], vec![0u32; self.documents.len()]);
        each_length(db, "passage_index", |id, n| words[id as usize - 1] = n.min(65535) as u16)?;
        each_length(db, "document_index", |id, n| {
            if let Ok(i) = self.documents.binary_search(&id) {
                names_words[i] = n;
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
        let first = First { words, texts, documents, names_words, ..First::default() };
        Ok(Outline { first: Arc::new(first), projects, analyzer: fact("analyzer_version")?, read_up_to: fact("read_up_to")? })
    }

    fn find(&self, words: &[Word]) -> Result<Vec<Found>> {
        let (pool, documents) = (&self.pool, &self.documents);
        words
            .par_iter()
            .map(|word| -> Result<Found> {
                let db = pool[rayon::current_thread_index().unwrap_or(0)].lock().unwrap();
                let mut found = Found::default();
                let column = if word.bigram { "body_bigrams" } else { "body" };
                each_word(&db, "passage_words", word.form, |id, c| {
                    if c == column {
                        match found.passages.last_mut() {
                            Some(last) if last.0 == id as u32 - 1 => last.1 += 1,
                            _ => found.passages.push((id as u32 - 1, 1)),
                        }
                    }
                })?;
                if !word.bigram {
                    each_word(&db, "document_words", word.form, |id, c| {
                        let column = match c {
                            "file_name" => 0,
                            "folder_path" => 1,
                            _ => 2,
                        };
                        if let Ok(d) = documents.binary_search(&id) {
                            match found.documents.last_mut() {
                                Some(last) if (last.0, last.1) == (d as u32, column) => last.2 += 1,
                                _ => found.documents.push((d as u32, column, 1)),
                            }
                        }
                    })?;
                }
                Ok(found)
            })
            .collect()
    }

    fn nearest(&self, question: &[f32], places: &[u32], settings: &Settings) -> Result<Nearest> {
        let bits = to_bits(question);
        let mut agree: Vec<((u32, Reverse<usize>), ())> = self
            .bits
            .par_chunks_exact(BITS_BYTES)
            .zip(places)
            .enumerate()
            .filter(|(_, (_, places))| **places > 0)
            .map(|(p, (b, _))| ((bits_agreement(&bits, b), Reverse(p)), ()))
            .collect();
        keep_nearest(&mut agree, settings.bits_candidates);
        let near: Vec<u32> = agree.into_iter().map(|((_, Reverse(p)), _)| p as u32).collect();
        let mut best: Vec<(f64, u32)> = self.cosines(question, &near)?.into_iter().zip(near).collect();
        keep_nearest(&mut best, settings.meaning_passages);
        Ok(Nearest { best, known: None })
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

    fn texts(&self, passages: &[u32]) -> Result<Vec<String>> {
        passages.iter().map(|&p| self.passage_text(p as i64 + 1)).collect()
    }

    fn names(&self, documents: &[u32]) -> Result<Vec<Name>> {
        let mut st = self.db.prepare_cached("SELECT f.name, d.date FROM document d JOIN file f USING (file_id) WHERE d.doc_id = ?1")?;
        let name = |&d: &u32| {
            let doc_id = self.documents[d as usize];
            Ok(st.query_row([doc_id], |r| Ok(Name { doc_id, file: r.get(0)?, date: r.get(1)? }))?)
        };
        documents.iter().map(name).collect()
    }

    fn facts(&self, project: u32) -> Result<String> {
        let mut st = self.db.prepare("SELECT field || ': ' || text FROM card WHERE project_id = ?1 ORDER BY card_id")?;
        let facts = st.query_map([self.projects[project as usize - 1]], |r| r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
        Ok(facts.join("\n"))
    }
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
