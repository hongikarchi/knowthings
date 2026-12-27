//! The packed parts of ADR-020 as the search reads them (`contracts/parts.md`): from this PC, and
//! what has not arrived from the file server.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use anyhow::{Context, Result};
use parts::bytes::{u16s, u32s};
use parts::codes::{self, HALF, Question, keep_nearest};
use parts::first::{self, First};
use parts::pages::Catalogue;
use parts::store::View;
use parts::version::Head;
use parts::words::{Index, read_list};
use rayon::prelude::*;
use rusqlite::{Connection, OptionalExtension};

use crate::settings::Settings;
use crate::store::{Found, Name, Nearest, Outline, Project, Store, Word};

/// Bytes of f1 and f2 of a passage.
const SCALE: usize = 4;
/// Questions to the catalogue at the same time. While it arrives, each waits for the file server
/// several times, so their number does not follow the processor's.
const ASKED_AT_ONCE: usize = 16;

pub struct Packed {
    view: View,
    first: Arc<First>,
    words: Vec<Layer>,
    names: Vec<Layer>,
    /// Open catalogues that nobody asks right now.
    catalogues: Mutex<Vec<Catalogue>>,
    asking: rayon::ThreadPool,
}

/// A layer of the word lists: its first number, its index, and the numbers of its two parts.
struct Layer {
    first: u32,
    index: Index,
    dictionary: usize,
    lists: usize,
}

impl Layer {
    fn block(&self, word: &Word, column: u8) -> Option<usize> {
        self.index.block(word.form.as_bytes(), column)
    }
}

impl Packed {
    /// Reads the part `first`, which has to arrive before the first question.
    pub fn open(view: View) -> Result<Packed> {
        let version = view.version();
        let part = version.part("first")?;
        let blocks = view.get(&(0..version.of(part).len()).map(|b| (part, b)).collect::<Vec<_>>())?;
        let first = First::read(&version.head, |name| {
            let sections = &version.head.parts[part].sections;
            let section = sections.iter().find(|s| s.name == name).with_context(|| format!("no section {name}"))?;
            let from = section.block as usize;
            Ok(blocks[from..from + section.bytes.div_ceil(first::BLOCK as u64) as usize].iter().flat_map(|b| b.iter().copied()).collect())
        })?;
        let layers = |kind: &str| -> Result<Vec<Layer>> {
            let layer = |(k, from): (u32, u32)| {
                let dictionary = format!("{kind}dictionary-{k}");
                Ok(Layer {
                    first: from,
                    index: Index::read(first.dictionary(&dictionary)?)?,
                    dictionary: version.part(&dictionary)?,
                    lists: version.part(&format!("{kind}lists-{k}"))?,
                })
            };
            version.layers(kind).into_iter().map(layer).collect()
        };
        let (words, names) = (layers("")?, layers("names-")?);
        let asking = rayon::ThreadPoolBuilder::new().num_threads(ASKED_AT_ONCE).build()?;
        Ok(Packed { first: Arc::new(first), words, names, catalogues: Mutex::default(), asking, view })
    }

    pub fn version(&self) -> &str {
        &self.view.adopted.pointer.version
    }

    pub fn head(&self) -> &Head {
        &self.view.version().head
    }

    /// Whether nothing is read from the file server any more.
    pub fn complete(&self) -> bool {
        self.view.adopted.complete()
    }

    /// The number of a document that this version holds.
    pub fn document(&self, doc_id: i64) -> Result<u32> {
        let sql = "SELECT document FROM document WHERE part_id = ?1
                   UNION ALL SELECT document FROM document JOIN file USING (file) WHERE file_id = ?1 AND part_id IS NULL";
        self.ask(|db| db.prepare_cached(sql)?.query_row([doc_id], |r| r.get(0)).optional()?.context("not_found"))
    }

    /// The passages of a document in order.
    pub fn passages(&self, document: u32) -> &[u32] {
        self.first.texts.row(self.first.documents.text[document as usize] as usize)
    }

    /// The whole text of a document.
    pub fn document_text(&self, document: u32) -> Result<String> {
        Ok(self.texts(self.passages(document))?.concat())
    }

    /// Where each passage of a document begins, in bytes of its text.
    pub fn starts(&self, document: u32) -> Result<Vec<usize>> {
        let sizes = self.view.version().part("passage-bytes")?;
        let runs = self.passages(document).chunk_by(|a, b| a + 1 == *b);
        let lengths = self.view.ranges(&runs.map(|run| (sizes, 2 * run[0] as u64..2 * (run[0] as u64 + run.len() as u64))).collect::<Vec<_>>())?;
        let mut at = 0;
        let start = |length: u16| {
            at += length as usize;
            at - length as usize
        };
        Ok(lengths.iter().flat_map(|run| u16s(run)).map(start).collect())
    }

    /// Asks the catalogue (`contracts/catalogue.sql`).
    pub fn ask<T>(&self, ask: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
        let free = self.catalogues.lock().unwrap().pop();
        let catalogue = free.map_or_else(|| Catalogue::open(&self.view), Ok)?;
        let answer = catalogue.ask(ask);
        self.catalogues.lock().unwrap().push(catalogue);
        answer
    }

    /// Asks for each of many, side by side.
    pub fn each<T: Sync, R: Send>(&self, all: &[T], ask: impl Fn(&T) -> Result<R> + Sync) -> Result<Vec<R>> {
        self.asking.install(|| all.par_iter().map(&ask).collect())
    }

    fn blocks(&self, part: usize) -> Result<Vec<parts::store::Data<'_>>> {
        self.view.get(&(0..self.view.version().of(part).len()).map(|b| (part, b)).collect::<Vec<_>>())
    }

    /// The nearness of some passages, by both bits when this PC holds the low ones.
    fn nearness(&self, question: &Question, passages: &[u32]) -> Result<Vec<f64>> {
        let version = self.view.version();
        let (high, scale, low) = (version.part("high")?, version.part("scale")?, version.part("low")?);
        let mut sizes = vec![(high, HALF), (scale, SCALE)];
        if self.view.holds(low) {
            sizes.push((low, HALF));
        }
        let place = |p: u32, (part, size): (usize, usize)| {
            let (block, at) = (version.head.parts[part].block as usize, p as usize * size);
            (part, at / block, at % block)
        };
        let wanted: Vec<(usize, usize)> =
            passages.iter().flat_map(|&p| sizes.iter().map(move |&s| place(p, s))).map(|(part, block, _)| (part, block)).collect();
        let blocks = self.view.get(&wanted)?;
        let near = |(&p, blocks): (&u32, &[parts::store::Data])| {
            let code = |i: usize| &blocks[i][place(p, sizes[i]).2..][..sizes[i].1];
            let (high, scale) = (code(0), code(1));
            let mut near = 0.0;
            match sizes.len() {
                2 => question.by_high(high, scale, |_, v| near = v),
                _ => near = question.by_both(high, code(2), u16::from_le_bytes([scale[2], scale[3]])),
            }
            near as f64
        };
        Ok(passages.par_iter().zip(blocks.par_chunks(sizes.len())).map(near).collect())
    }

    /// The nearest passages of the groups that are nearest to the question, and of the group that
    /// holds what was added since the groups were made.
    fn in_groups(&self, question: &Question, places: &[u32], settings: &Settings) -> Result<Nearest> {
        let (high, low, scale) = self.first.centres();
        let both = |high: &[u8], low: &[u8], scale: &[u8], i: usize| {
            let f2 = u16::from_le_bytes([scale[i * SCALE + 2], scale[i * SCALE + 3]]);
            question.by_both(&high[i * HALF..][..HALF], &low[i * HALF..][..HALF], f2)
        };
        let count = scale.len() / SCALE;
        let mut centres: Vec<(f32, usize)> = (0..count).map(|c| (both(high, low, scale, c), c)).collect();
        keep_nearest(&mut centres, settings.groups_read);
        let part = self.view.version().part("groups")?;
        let groups = self.view.get(&centres.iter().map(|c| c.1).chain([count]).map(|c| (part, c)).collect::<Vec<_>>())?;
        let known = groups.par_iter().map(|group| {
            let (n, rest) = group.split_first_chunk().context("bad group")?;
            let n = u32::from_le_bytes(*n) as usize;
            let (numbers, rest) = rest.split_at_checked(4 * n).context("bad group")?;
            let (high, rest) = rest.split_at_checked(HALF * n).context("bad group")?;
            let (low, scale) = rest.split_at_checked(HALF * n).context("bad group")?;
            Ok(u32s(numbers).enumerate().map(|(i, p)| (p, both(high, low, scale, i) as f64)).collect::<Vec<_>>())
        });
        let known: HashMap<u32, f64> = known.collect::<Result<Vec<_>>>()?.into_iter().flatten().collect();
        let mut best: Vec<(f64, u32)> = known.iter().filter(|(p, _)| places[**p as usize] > 0).map(|(p, v)| (*v, *p)).collect();
        keep_nearest(&mut best, settings.meaning_passages);
        Ok(Nearest { best, known: Some(known) })
    }
}

impl Store for Packed {
    fn outline(&mut self) -> Result<Outline> {
        let projects = self.ask(|db| {
            let mut names = db.prepare("SELECT project, project_id, name FROM project ORDER BY project_id")?;
            let mut aliases = db.prepare("SELECT alias_written FROM project_alias WHERE project = ?1 AND source = 'names_v1'")?;
            let rows = names.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
            let project = |(number, id, name)| {
                Ok(Project::new(number, id, name, aliases.query_map([number], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?))
            };
            rows.into_iter().map(project).collect()
        })?;
        let head = &self.view.version().head;
        Ok(Outline { first: self.first.clone(), projects, analyzer: head.analyzer.version.clone(), read_up_to: head.read_up_to.clone() })
    }

    fn find(&self, words: &[Word]) -> Result<Vec<Found>> {
        // where each word may stand: its place among `words`, its column, and the block of a dictionary
        let mut asked: Vec<(usize, u8, &Layer, usize)> = Vec::new();
        for (w, word) in words.iter().enumerate() {
            let columns: &[(&[Layer], u8)] =
                if word.bigram { &[(&self.words, 1)] } else { &[(&self.words, 0), (&self.names, 0), (&self.names, 1), (&self.names, 2)] };
            for &(layers, column) in columns {
                let block = |layer| Some((w, column, layer, Layer::block(layer, word, column)?));
                asked.extend(layers.iter().filter_map(block));
            }
        }
        let blocks = self.view.get(&asked.iter().map(|a| (a.2.dictionary, a.3)).collect::<Vec<_>>())?;
        let (mut lists, mut ranges) = (Vec::new(), Vec::new());
        for (&(w, column, layer, block), bytes) in asked.iter().zip(&blocks) {
            if let Some(found) = layer.index.look_up(block, bytes, words[w].form.as_bytes(), column)? {
                lists.push((w, column, layer));
                ranges.push((layer.lists, found.list));
            }
        }
        let read = |(&(_, _, layer), list): (&(usize, u8, &Layer), Vec<u8>)| -> Result<Vec<(u32, u32)>> {
            let mut all = Vec::new();
            read_list(&list, layer.first, |number, count| all.push((number, count)))?;
            Ok(all)
        };
        let read: Vec<Vec<(u32, u32)>> = lists.par_iter().zip(self.view.ranges(&ranges)?).map(read).collect::<Result<_>>()?;
        let mut found: Vec<Found> = words.iter().map(|_| Found::default()).collect();
        for ((w, column, layer), list) in lists.into_iter().zip(read) {
            if self.names.iter().any(|l| l.lists == layer.lists) {
                found[w].documents.extend(list.into_iter().map(|(d, n)| (d, column, n)));
            } else {
                found[w].passages.extend(list);
            }
        }
        Ok(found)
    }

    fn nearest(&self, question: &[f32], places: &[u32], settings: &Settings) -> Result<Nearest> {
        let (version, question) = (self.view.version(), Question::new(question, &self.first.mean));
        let (high, scale) = (version.part("high")?, version.part("scale")?);
        if !(self.view.holds(high) && self.view.holds(scale)) {
            return self.in_groups(&question, places, settings);
        }
        let (highs, scales) = (self.blocks(high)?, self.blocks(scale)?);
        let (high, scale) = (version.head.parts[high].block as usize / HALF, version.head.parts[scale].block as usize / SCALE);
        let none = || codes::Nearest::new(settings.high_candidates);
        let scan = |mut near: codes::Nearest, (b, codes): (usize, &parts::store::Data)| {
            let first = b * high;
            question.by_high(codes, &scales[first / scale][first % scale * SCALE..], |i, v| {
                if places[first + i] > 0 {
                    near.add(v, (first + i) as u32);
                }
            });
            near
        };
        let mut found = highs.par_iter().enumerate().fold(none, scan).reduce(none, codes::Nearest::join).found;
        keep_nearest(&mut found, settings.high_candidates);
        let passages: Vec<u32> = found.into_iter().map(|f| f.1).collect();
        let mut best: Vec<(f64, u32)> = self.nearness(&question, &passages)?.into_iter().zip(passages).collect();
        keep_nearest(&mut best, settings.meaning_passages);
        Ok(Nearest { best, known: None })
    }

    fn cosines(&self, question: &[f32], passages: &[u32]) -> Result<Vec<f64>> {
        self.nearness(&Question::new(question, &self.first.mean), passages)
    }

    fn texts(&self, passages: &[u32]) -> Result<Vec<String>> {
        let version = self.view.version();
        let (text, sizes) = (version.part("text")?, version.part("passage-bytes")?);
        let block = |p: u32| self.first.text_blocks.partition_point(|first| *first <= p) - 1;
        // the lengths from the first passage of a block to the passage lead to its place
        let lengths = |&p: &u32| (sizes, 2 * self.first.text_blocks[block(p)] as u64..2 * (p as u64 + 1));
        let (lengths, blocks) = rayon::join(
            || self.view.ranges(&passages.iter().map(lengths).collect::<Vec<_>>()),
            || self.view.get(&passages.iter().map(|&p| (text, block(p))).collect::<Vec<_>>()),
        );
        let cut = |(lengths, block): (Vec<u8>, parts::store::Data)| {
            let end: usize = u16s(&lengths).map(usize::from).sum();
            let length = u16s(&lengths).last().map_or(0, usize::from);
            Ok(String::from_utf8(block.get(end - length..end).context("outside a text")?.to_vec())?)
        };
        lengths?.into_iter().zip(blocks?).map(cut).collect()
    }

    fn names(&self, documents: &[u32]) -> Result<Vec<Name>> {
        let name = |&document: &u32| {
            self.ask(|db| {
                let mut st = db.prepare_cached(
                    "SELECT coalesce(d.part_id, f.file_id), f.name, f.date FROM document d JOIN file f USING (file) WHERE document = ?1",
                )?;
                Ok(st.query_row([document], |r| Ok(Name { doc_id: r.get(0)?, file: r.get(1)?, date: r.get(2)? }))?)
            })
        };
        self.each(documents, name)
    }

    fn facts(&self, project: u32) -> Result<String> {
        self.ask(|db| {
            let mut st = db.prepare_cached("SELECT field || ': ' || text FROM card WHERE project = ?1 ORDER BY card_id")?;
            Ok(st.query_map([project], |r| r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?.join("\n"))
        })
    }
}
