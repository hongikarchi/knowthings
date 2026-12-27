//! Makes the parts of a working database and publishes them. A first publication and an update are
//! one path: an update goes on from the version published last, and gives what that version already
//! has the numbers it has there, which it finds by the content and not by a file of its own.

use std::borrow::Cow;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

use anyhow::{Context, Result, bail, ensure};
use common::layout::each_length;
use common::lists::Lists;
use common::model::DIMS;
use rayon::prelude::*;
use serde::Serialize;
use tempfile::NamedTempFile;

use crate::bytes::{u16s, u32s};
use crate::codes::{Code, HALF, code, unit, vector};
use crate::first::{self, CENTRE, Documents, First};
use crate::folder::{Folder, Writer};
use crate::groups::{Centres, section, train};
use crate::source::Source;
use crate::version::{Block, Hash, Head, MadeBy, Packing, Part, Section, Version, hash};
use crate::words::{self, Layer};
use crate::{ModelFile, catalogue};

const BLOCK: usize = 262_144;
const LISTS_BLOCK: usize = 65_536;
/// Of the parts from which a question needs a few bytes here and there.
const SMALL_BLOCK: usize = 16_384;
/// Vectors, evenly spread, that the mean and the centres are taken from.
const SAMPLE: usize = 80_000;
/// Codes or texts that are read at a time.
const AT_ONCE: usize = 262_144;
/// Everything is made anew when more than one passage in this many is held by no document.
const DEAD: usize = 20;
/// Later layers of a word list are joined when there are more, and all layers when the later ones
/// hold more than a tenth of the first.
const LAYERS: usize = 8;

const PASSAGE_COLUMNS: [&str; 2] = ["body", "body_bigrams"];
const NAME_COLUMNS: [&str; 3] = ["file_name", "folder_path", "first_line"];

pub struct Settings {
    pub groups: usize,
    /// The most passages added since the groups were made, before all are put into them again.
    pub loose: usize,
    /// Make everything anew, whatever is published.
    pub anew: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { groups: 8192, loose: 10_000, anew: false }
    }
}

#[derive(Serialize, Debug)]
pub struct Report {
    pub version: String,
    /// Why everything was made anew, when it was.
    pub anew: Option<String>,
    pub passages: u32,
    pub new_passages: usize,
    pub dead_passages: usize,
    pub documents: u32,
    pub new_documents: usize,
    /// Bytes written to the publication folder.
    pub written: u64,
    /// Bytes that a PC with the version before receives.
    pub to_receive: u64,
}

/// The version published last.
struct Base {
    version: Version,
    first: First,
    passage_bytes: Vec<u16>,
    /// In order: the hash of each passage's text and its number.
    passages: Vec<(Hash, u32)>,
    /// In order: the id of each live document and its number.
    documents: Vec<(i64, u32)>,
    catalogue: Vec<u8>,
    last_text: Vec<u8>,
}

impl Base {
    fn read(folder: &Folder, version: Version) -> Result<Base> {
        let part = |name: &str| folder.part(&version, version.part(name)?);
        let first = read_first(folder, &version)?;
        let passage_bytes: Vec<u16> = u16s(&part("passage-bytes")?).collect();
        ensure!(passage_bytes.len() == version.head.passages as usize, "bad part passage-bytes");
        let text = version.part("text")?;
        ensure!(version.of(text).len() == first.text_blocks.len(), "bad part text");
        let hashes = |b: usize| -> Result<Vec<(Hash, u32)>> {
            let (bytes, start) = (folder.block(&version, text, b)?, first.text_blocks[b] as usize);
            let end = first.text_blocks.get(b + 1).map_or(passage_bytes.len(), |e| *e as usize);
            let (mut at, mut out) = (0, Vec::with_capacity(end - start));
            for (p, length) in passage_bytes.iter().enumerate().take(end).skip(start) {
                out.push((hash(bytes.get(at..at + *length as usize).context("bad part text")?), p as u32));
                at += *length as usize;
            }
            ensure!(at == bytes.len(), "bad part text");
            Ok(out)
        };
        let blocks: Vec<_> = (0..first.text_blocks.len()).into_par_iter().map(hashes).collect::<Result<_>>()?;
        let mut passages = blocks.concat();
        passages.par_sort_unstable();
        let catalogue = part("catalogue")?;
        let mut file = NamedTempFile::new()?;
        file.write_all(&catalogue)?;
        let documents = rusqlite::Connection::open(file.path())?
            .prepare("SELECT coalesce(part_id, file_id), document FROM document JOIN file USING (file) ORDER BY 1")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let last_text = match first.text_blocks.len() {
            0 => Vec::new(),
            n => folder.block(&version, text, n - 1)?,
        };
        Ok(Base { first, passage_bytes, passages, documents, catalogue, last_text, version })
    }

    /// Whether its words and vectors are made as those of the database are.
    fn fits(&self, head: &Head) -> Result<()> {
        let own = &self.version.head;
        ensure!(own.analyzer == head.analyzer, "the words are cut in another way");
        ensure!(own.vectors == head.vectors, "the vectors are made in another way");
        ensure!(own.passages > 0, "no passage was published");
        Ok(())
    }
}

/// The part `first` of a version in the publication folder.
pub fn read_first(folder: &Folder, version: &Version) -> Result<First> {
    let part = version.part("first")?;
    let sections = &version.head.parts[part].sections;
    First::read(&version.head, |name| {
        let section = sections.iter().find(|s| s.name == name).with_context(|| format!("no section {name}"))?;
        let blocks = section.block as usize..section.block as usize + section.bytes.div_ceil(first::BLOCK as u64) as usize;
        Ok(blocks.map(|b| folder.block(version, part, b)).collect::<Result<Vec<_>>>()?.concat())
    })
}

const NONE: u32 = u32::MAX;

/// The numbers of what the database holds, by the place in `Source`. New ones follow those of the
/// base, in the order in which the texts hold them.
struct Numbers {
    /// `NONE` for a passage that no text holds.
    passages: Vec<u32>,
    texts: Vec<u32>,
    documents: Vec<u32>,
    /// The places of the new ones, in the order of their numbers.
    new_passages: Vec<u32>,
    new_texts: Vec<u32>,
    new_documents: Vec<u32>,
    /// Passages of the base that no document holds any more.
    dead: usize,
}

fn number(source: &Source, base: Option<&Base>) -> Result<Numbers> {
    let empty = Lists::default();
    let (mut passages, base_texts) = (vec![NONE; source.passages.len()], base.map_or(&empty, |b| &b.first.texts));
    let mut own: Vec<(Hash, u32)> = source.passages.iter().enumerate().map(|(i, p)| (p.hash, i as u32)).collect();
    own.par_sort_unstable();
    ensure!(own.windows(2).all(|w| w[0].0 != w[1].0), "a passage stands in the database twice");
    let mut published = base.map_or(&[][..], |b| &b.passages).iter().peekable();
    for (hash, place) in own {
        while published.next_if(|b| b.0 < hash).is_some() {}
        if let Some((_, number)) = published.next_if(|b| b.0 == hash) {
            passages[place as usize] = *number;
        }
    }

    let known: HashMap<&[u32], u32> = (0..base_texts.rows()).map(|t| (base_texts.row(t), t as u32)).collect();
    let mut held = vec![false; base.map_or(0, |b| b.passage_bytes.len())];
    let (mut texts, mut new_passages, mut new_texts, mut row) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for t in 0..source.texts.rows() {
        row.clear();
        for &place in source.texts.row(t) {
            let number = &mut passages[place as usize];
            if *number == NONE {
                *number = (held.len() + new_passages.len()) as u32;
                new_passages.push(place);
            }
            row.push(*number);
            if let Some(held) = held.get_mut(*number as usize) {
                *held = true;
            }
        }
        texts.push(known.get(row.as_slice()).copied().unwrap_or_else(|| {
            new_texts.push(t as u32);
            (base_texts.rows() + new_texts.len() - 1) as u32
        }));
    }

    // The id of a document stands for its name and folder too: it is made of its path.
    let published = |id: i64, text: u32| {
        let base = base?;
        let number = base.documents[base.documents.binary_search_by_key(&id, |d| d.0).ok()?].1;
        (base.first.documents.text[number as usize] == text).then_some(number)
    };
    let mut documents: Vec<u32> =
        source.documents.iter().map(|d| published(d.id, texts[d.text as usize]).unwrap_or(NONE)).collect();
    let mut new_documents: Vec<u32> = (0..documents.len() as u32).filter(|&d| documents[d as usize] == NONE).collect();
    new_documents.sort_by_key(|&d| (texts[source.documents[d as usize].text as usize], source.documents[d as usize].id));
    let first = base.map_or(0, |b| b.version.head.documents);
    new_documents.iter().zip(first..).for_each(|(&d, n)| documents[d as usize] = n);
    let dead = held.iter().filter(|h| !**h).count();
    Ok(Numbers { passages, texts, documents, new_passages, new_texts, new_documents, dead })
}

/// The codes of some passages, one after the other.
#[derive(Default)]
struct Codes {
    high: Vec<u8>,
    low: Vec<u8>,
    scale: Vec<u8>,
}

impl Codes {
    fn read(source: &Source, ids: &[i64], mean: &[f32], go: impl Fn() -> Result<()>) -> Result<Codes> {
        let mut codes = Codes::default();
        codes.high.reserve_exact(ids.len() * HALF);
        codes.low.reserve_exact(ids.len() * HALF);
        for ids in ids.chunks(AT_ONCE) {
            go()?;
            source.values("passage_vector", "vector", ids, |_, v| Ok(code(checked(v)?, mean)))?.iter().for_each(|c| codes.push(c));
        }
        Ok(codes)
    }

    fn push(&mut self, code: &Code) {
        self.high.extend(code.high);
        self.low.extend(code.low);
        self.scale.extend([code.f1.to_le_bytes(), code.f2.to_le_bytes()].as_flattened());
    }

    /// A block of `groups`: some of the passages with their numbers, in ascending order.
    fn group(&self, members: impl Iterator<Item = (u32, usize)> + Clone) -> Vec<u8> {
        let mut out = (members.clone().count() as u32).to_le_bytes().to_vec();
        members.clone().for_each(|(number, _)| out.extend(number.to_le_bytes()));
        for (all, size) in [(&self.high, HALF), (&self.low, HALF), (&self.scale, 4)] {
            members.clone().for_each(|(_, i)| out.extend(&all[i * size..(i + 1) * size]));
        }
        out
    }
}

fn checked(vector: &[u8]) -> Result<&[u8]> {
    ensure!(vector.len() == DIMS, "a vector has {} dimensions", vector.len());
    Ok(vector)
}

struct Maker<'a> {
    folder: &'a Folder,
    source: &'a Source,
    base: Option<&'a Base>,
    writer: Writer<'a>,
    parts: Vec<(Part, Vec<Block>)>,
    dictionaries: Vec<(String, Vec<u8>)>,
}

/// Makes and publishes the parts of a working database. `model` names the model whose vectors the
/// database holds, in the form that a reader runs.
pub fn publish(database: &Path, folder: &Path, model: &ModelFile, settings: &Settings, gate: &Mutex<bool>) -> Result<Report> {
    let start = Instant::now();
    let step = |what: &str| eprintln!("{what}: {:.0} s", start.elapsed().as_secs_f64());
    fs::create_dir_all(folder)?;
    let folder = &Folder::new(folder);
    let source = &Source::open(database)?;
    step("database read");
    let mut head = Head {
        built_at: source.fact("built_at")?.into(),
        read_up_to: source.fact("read_up_to")?.into(),
        archive_root: source.fact("archive_root")?.into(),
        analyzer: MadeBy { version: source.fact("analyzer_version")?.into(), settings: source.fact("analyzer_settings")?.into() },
        vectors: ["model_name", "model_version", "vector_dims", "vector_bytes_method"].map(|k| source.fact(k)).into_iter().collect::<Result<Vec<_>>>()?.join(" "),
        passages: 0,
        texts: 0,
        documents: 0,
        parts: Vec::new(),
    };

    // What is published, unless everything is to be made anew. Only what the published version holds
    // may decide that every PC receives all again: any other fault ends the run.
    let before = folder.newest();
    let usable = |before: Result<Option<Version>>| -> Result<(Base, Numbers)> {
        let base = Base::read(folder, before?.context("nothing is published")?)?;
        base.fits(&head)?;
        let numbers = number(source, Some(&base))?;
        ensure!(numbers.dead * DEAD <= base.passage_bytes.len(), "too many passages are held by no document");
        words_agree(source, &base, &numbers)?;
        Ok((base, numbers))
    };
    let mut why = None;
    let (base, numbers) = match if settings.anew { Err(anyhow::anyhow!("asked for")) } else { usable(before) } {
        Ok((base, numbers)) => (Some(base), numbers),
        Err(e) if !settings.anew && !folder.caused(&e) => return Err(e),
        Err(e) => {
            why = Some(format!("{e:#}"));
            (None, number(source, None)?)
        }
    };
    let base = base.as_ref();
    step("numbers given");
    head.passages = base.map_or(0, |b| b.version.head.passages) + numbers.new_passages.len() as u32;
    head.texts = base.map_or(0, |b| b.version.head.texts) + numbers.new_texts.len() as u32;
    head.documents = base.map_or(0, |b| b.version.head.documents) + numbers.new_documents.len() as u32;

    let writer = Writer::new(folder, base.map(|b| &b.version), gate)?;
    let mut maker = Maker { folder, source, base, writer, parts: Vec::new(), dictionaries: Vec::new() };
    let live = source.documents.iter().zip(&numbers.documents).map(|(d, n)| (d.id, *n)).collect::<Vec<_>>();
    let projects = maker.catalogue(&live)?;
    step("catalogue made");
    let (mean, centres) = maker.vectors(&numbers, head.passages, settings)?;
    step("vectors cut");
    let text_blocks = maker.texts(&numbers)?;
    step("texts packed");

    let by_id = |ids: Vec<i64>, numbers: &[u32]| {
        let mut all = vec![NONE; ids.last().map_or(0, |id| *id as usize + 1)];
        ids.iter().zip(numbers).for_each(|(id, n)| all[*id as usize] = *n);
        all
    };
    let passages = by_id(source.passages.iter().map(|p| p.id).collect(), &numbers.passages);
    let passage = |id: i64| passages.get(id as usize).copied().unwrap_or(NONE);
    let document = |id: i64| live.binary_search_by_key(&id, |d| d.0).map_or(NONE, |i| live[i].1);
    maker.words("", "passage_index", &PASSAGE_COLUMNS, passage, head.passages)?;
    step("words listed");
    maker.words("names-", "document_index", &NAME_COLUMNS, document, head.documents)?;
    step("names listed");

    // What the search keeps in memory.
    let db = source.connect()?;
    let mut words = base.map_or(Vec::new(), |b| b.first.words.clone());
    words.resize(head.passages as usize, 0);
    let mut longest = 0;
    each_length(&db, "passage_index", |id, n| {
        if let Some(words) = words.get_mut(passage(id) as usize) {
            (*words, longest) = (n as u16, longest.max(n));
        }
    })?;
    ensure!(longest <= u16::MAX as u32, "a passage has too many words for the parts");
    let mut names_words = base.map_or(Vec::new(), |b| b.first.names_words.clone());
    names_words.resize(head.documents as usize, 0);
    each_length(&db, "document_index", |id, n| {
        if let Some(words) = names_words.get_mut(document(id) as usize) {
            *words = n;
        }
    })?;
    let texts = (0..head.texts as usize - numbers.new_texts.len()).map(|t| base.unwrap().first.texts.row(t).to_vec());
    let new = numbers.new_texts.iter().map(|&t| source.texts.row(t as usize).iter().map(|&p| numbers.passages[p as usize]).collect());
    let mut all_texts = Lists::default();
    texts.chain(new).for_each(|row: Vec<u32>| all_texts.push(row));
    let documents = documents(source, base, &numbers, &projects, head.documents as usize)?;
    let dictionaries = std::mem::take(&mut maker.dictionaries);
    let first = First { words, texts: all_texts, documents, names_words, mean, centres, text_blocks, dictionaries };
    maker.first(&first)?;
    step("first part made");

    maker.parts.sort_by_key(|(p, _)| order(&p.name, p.first));
    let (parts, blocks): (Vec<Part>, Vec<Vec<Block>>) = maker.parts.into_iter().unzip();
    let version = Version::new(Head { parts, ..head }, blocks.concat())?;
    let known: HashSet<Hash> = base.iter().flat_map(|b| &b.version.blocks).map(|b| b.hash).collect();
    let kept = (0..version.head.parts.len()).filter(|&p| version.head.parts[p].kept).flat_map(|p| version.of(p));
    let to_receive = kept.filter(|b| !known.contains(&b.hash)).map(|b| b.length as u64).sum();
    maker.writer.end_pack()?;
    let written = maker.writer.written;
    let name = maker.writer.publish(&version, model)?;
    step("published");
    Ok(Report {
        version: name,
        anew: why,
        passages: version.head.passages,
        new_passages: numbers.new_passages.len(),
        dead_passages: numbers.dead,
        documents: version.head.documents,
        new_documents: numbers.new_documents.len(),
        written,
        to_receive,
    })
}

/// The passages that keep their number have as many words as published. Otherwise the words are
/// cut in another way than the version of the analyzer tells.
fn words_agree(source: &Source, base: &Base, numbers: &Numbers) -> Result<()> {
    let mut agree = true;
    each_length(&source.connect()?, "passage_index", |id, n| {
        let number = source.place(id).map_or(NONE, |p| numbers.passages[p]);
        agree &= base.first.words.get(number as usize).is_none_or(|w| *w as u32 == n);
    })?;
    ensure!(agree, "the words are cut in another way");
    Ok(())
}

/// Order of arrival (`contracts/parts.md`): layers one after the other.
fn order(name: &str, first: u32) -> (usize, u32, bool) {
    const ORDER: [&str; 9] = ["first", "passage-bytes", "catalogue", "high", "scale", "names-", "low", "text", "groups"];
    let lists = name.contains("lists-");
    match name {
        n if n.starts_with("names-") => (6, first, lists),
        n if n.starts_with("dictionary-") || lists => (5, first, lists),
        n => (ORDER.iter().position(|o| *o == n).map_or(usize::MAX, |i| if i < 5 { i } else { i + 1 }), 0, false),
    }
}

fn documents(source: &Source, base: Option<&Base>, numbers: &Numbers, projects: &HashMap<i64, u32>, count: usize) -> Result<Documents> {
    let mut d = base.map_or(Documents::default(), |b| b.first.documents.clone());
    d.text.resize(count, 0);
    d.project.resize(count, 0);
    d.year.resize(count, 0);
    d.copy.resize(count, 0);
    d.order.resize(count, 0);
    d.live = vec![false; count];
    for (own, &n) in source.documents.iter().zip(&numbers.documents) {
        let n = n as usize;
        let leader = source.documents.binary_search_by_key(&own.copy_group, |d| d.id).ok().context("no document leads a copy group")?;
        d.text[n] = numbers.texts[own.text as usize];
        d.project[n] = own.project.map_or(Some(0), |p| projects.get(&p).copied()).context("a document names no project")?;
        d.year[n] = own.year;
        d.copy[n] = numbers.documents[leader];
        d.order[n] = (own.id >> 37) as u16;
        ensure!(!d.live[n], "two documents have one number");
        d.live[n] = true;
    }
    Ok(d)
}

impl Maker<'_> {
    fn add(&mut self, name: &str, block: usize, packing: Packing, bytes: u64, blocks: Vec<Block>) -> &mut Part {
        let kept = name != "groups";
        let part = Part {
            name: name.into(),
            form: 1,
            required: kept,
            kept,
            packing,
            block: block as u32,
            bytes,
            blocks: blocks.len() as u32,
            first: 0,
            sections: Vec::new(),
        };
        self.parts.push((part, blocks));
        &mut self.parts.last_mut().unwrap().0
    }

    /// A part of the base that stays as it is.
    fn keep(&mut self, name: &str) -> Result<()> {
        let version = &self.base.unwrap().version;
        let part = version.part(name)?;
        self.parts.push((version.head.parts[part].clone(), version.of(part).to_vec()));
        if let Ok(section) = self.base.unwrap().first.dictionary(name) {
            self.dictionaries.push((name.into(), section.to_vec()));
        }
        Ok(())
    }

    /// A part with one entry of a fixed size per passage: the full blocks of the base stay, its last
    /// one is filled up with what is new.
    fn grow(&mut self, name: &str, mut size: usize, packing: Packing, new: &[u8]) -> Result<()> {
        let (mut blocks, mut tail, mut bytes) = (Vec::new(), Vec::new(), new.len() as u64);
        if let Some(base) = self.base {
            let part = base.version.part(name)?;
            blocks = base.version.of(part).to_vec();
            size = base.version.head.parts[part].block as usize;
            bytes += base.version.head.parts[part].bytes;
            if base.version.head.parts[part].bytes % size as u64 != 0 {
                tail = self.folder.block(&base.version, part, blocks.len() - 1)?;
                blocks.pop();
            }
        }
        let all: Cow<[u8]> = if tail.is_empty() { new.into() } else { [&tail, new].concat().into() };
        let level = (packing == Packing::Zstd).then_some(19);
        blocks.extend(self.writer.put(level, &all.chunks(size).collect::<Vec<_>>())?);
        self.add(name, size, packing, bytes, blocks);
        Ok(())
    }

    /// Returns the number of each project by its id.
    fn catalogue(&mut self, live: &[(i64, u32)]) -> Result<HashMap<i64, u32>> {
        let mut file = NamedTempFile::new()?;
        if let Some(base) = self.base {
            file.write_all(&base.catalogue)?;
        }
        let projects = catalogue::sync(file.path(), &self.source.file, live)?;
        let bytes = fs::read(file.path())?;
        let blocks = self.writer.put(Some(19), &bytes.chunks(SMALL_BLOCK).collect::<Vec<_>>())?;
        self.add("catalogue", SMALL_BLOCK, Packing::Zstd, bytes.len() as u64, blocks);
        Ok(projects)
    }

    /// The parts that hold vectors. Returns the mean and the section `centres`.
    fn vectors(&mut self, numbers: &Numbers, count: u32, settings: &Settings) -> Result<(Vec<f32>, Vec<u8>)> {
        let source = self.source;
        let ids = |places: &[u32]| -> Vec<i64> { places.iter().map(|&p| source.passages[p as usize].id).collect() };
        let new = ids(&numbers.new_passages);
        let (mean, centres) = match self.base {
            Some(base) => (base.first.mean.clone(), base.first.centres.clone()),
            None => {
                let some: Vec<i64> = new.iter().copied().step_by(new.len().div_ceil(SAMPLE).max(1)).collect();
                let sample = source.values("passage_vector", "vector", &some, |_, v| Ok(checked(v)?.to_vec()))?;
                let mut mean = vec![0f32; DIMS];
                sample.iter().for_each(|v| mean.iter_mut().zip(unit(v)).for_each(|(m, x)| *m += x / sample.len() as f32));
                let centres = section(&train(&sample, settings.groups.min(sample.len())), &mean);
                (mean, centres)
            }
        };
        let codes = Codes::read(source, &new, &mean, || self.writer.go())?;
        self.grow("high", BLOCK, Packing::Raw, &codes.high)?;
        self.grow("scale", BLOCK, Packing::Raw, &codes.scale)?;
        self.grow("low", BLOCK, Packing::Raw, &codes.low)?;

        let first = count as usize - new.len();
        let members = |range: std::ops::Range<usize>| range.map(move |i| ((first + i) as u32, i));
        self.writer.end_pack()?;
        if let Some(base) = self.base {
            let part = base.version.part("groups")?;
            let (mut blocks, mut bytes) = (base.version.of(part).to_vec(), base.version.head.parts[part].bytes);
            let last = self.folder.block(&base.version, part, blocks.len() - 1)?;
            let loose = u32s(&last[..4]).next().unwrap() as usize;
            if loose + new.len() <= settings.loose {
                // The passages of the last group, then the new ones.
                let mut all = Codes::default();
                let (numbers, rest) = last[4..].split_at(4 * loose);
                let (high, rest) = rest.split_at(HALF * loose);
                let (low, scale) = rest.split_at(HALF * loose);
                all.high = [high, &codes.high].concat();
                all.low = [low, &codes.low].concat();
                all.scale = [scale, &codes.scale].concat();
                let numbers: Vec<u32> = u32s(numbers).chain(members(0..new.len()).map(|m| m.0)).collect();
                let block = all.group(numbers.iter().copied().zip(0..));
                bytes += (block.len() - last.len()) as u64;
                blocks.pop();
                blocks.extend(self.writer.put(None, &[block])?);
                let most = base.version.head.parts[part].block as usize;
                self.add("groups", most.max(blocks.last().unwrap().length as usize), Packing::Raw, bytes, blocks);
                self.writer.end_pack()?;
                return Ok((mean, centres));
            }
        }
        // Every passage that a text holds goes to its nearest centre. The last group is empty.
        let mut all: Vec<(u32, i64)> = numbers.passages.iter().zip(&source.passages).filter(|(n, _)| **n != NONE).map(|(n, p)| (*n, p.id)).collect();
        all.par_sort_unstable();
        let ids: Vec<i64> = all.iter().map(|a| a.1).collect();
        let codes = if self.base.is_some() { Codes::read(source, &ids, &mean, || self.writer.go())? } else { codes };
        let (high, rest) = centres.split_at(centres.len() / CENTRE * HALF);
        let (low, scale) = rest.split_at(high.len());
        let factors: Vec<u16> = u16s(scale).skip(1).step_by(2).collect();
        let vectors: Vec<[f32; DIMS]> = high.chunks(HALF).zip(low.chunks(HALF)).zip(&factors).map(|((h, l), f)| vector(h, l, *f, &mean)).collect();
        let table = Centres::new(&vectors);
        let mut groups: Vec<Vec<usize>> = vec![Vec::new(); factors.len() + 1];
        for (chunk, ids) in ids.chunks(AT_ONCE).enumerate() {
            self.writer.go()?;
            let vectors = source.values("passage_vector", "vector", ids, |_, v| Ok(checked(v)?.to_vec()))?;
            for (i, group) in table.nearest(&vectors).into_iter().enumerate() {
                groups[group as usize].push(chunk * AT_ONCE + i);
            }
        }
        let (mut blocks, mut bytes, mut most) = (Vec::new(), 0, 0);
        for some in groups.chunks(256) {
            let some: Vec<Vec<u8>> = some.par_iter().map(|g| codes.group(g.iter().map(|&i| (all[i].0, i)))).collect();
            bytes += some.iter().map(|b| b.len() as u64).sum::<u64>();
            most = some.iter().map(Vec::len).max().unwrap_or(0).max(most);
            blocks.extend(self.writer.put(None, &some)?);
        }
        self.add("groups", most, Packing::Raw, bytes, blocks);
        self.writer.end_pack()?;
        Ok((mean, centres))
    }

    /// The parts `passage-bytes` and `text`. Returns the first passage of each block of `text`.
    fn texts(&mut self, numbers: &Numbers) -> Result<Vec<u32>> {
        let source = self.source;
        let lengths = numbers.new_passages.iter().map(|&p| source.passages[p as usize].bytes);
        let column: Vec<u8> = lengths.clone().flat_map(|b| b.to_le_bytes()).collect();
        self.grow("passage-bytes", SMALL_BLOCK, Packing::Zstd, &column)?;

        let (mut starts, mut blocks, mut bytes) = (Vec::new(), Vec::new(), 0);
        let (mut open, mut first): (Vec<u8>, u32) = (Vec::new(), 0);
        if let Some(base) = self.base {
            let part = base.version.part("text")?;
            (starts, blocks) = (base.first.text_blocks.clone(), base.version.of(part).to_vec());
            bytes = base.version.head.parts[part].bytes;
            (open, first) = (base.last_text.clone(), base.version.head.passages);
            blocks.pop();
        }
        if starts.is_empty() && !numbers.new_passages.is_empty() {
            starts.push(0);
        }
        let (kept, mut at) = (starts.len(), open.len());
        for (length, number) in lengths.zip(first..) {
            if at + length as usize > BLOCK {
                starts.push(number);
                at = 0;
            }
            at += length as usize;
            bytes += length as u64;
        }
        // The open block and the new ones, a few at a time.
        let ends = starts.iter().skip(kept).map(|s| (s - first) as usize).chain([numbers.new_passages.len()]);
        let ends: Vec<usize> = if starts.is_empty() { Vec::new() } else { ends.collect() };
        let mut from = 0;
        for some in ends.chunks(160) {
            let until = some[some.len() - 1];
            let ids: Vec<i64> = numbers.new_passages[from..until].iter().map(|&p| source.passages[p as usize].id).collect();
            let texts = source.values("passage", "text", &ids, |_, t| Ok(t.to_vec()))?;
            let filled: Vec<Vec<u8>> = some
                .iter()
                .scan(from, |start, &end| Some(&texts[std::mem::replace(start, end) - from..end - from]))
                .map(|texts| [std::mem::take(&mut open), texts.concat()].concat())
                .collect();
            blocks.extend(self.writer.put(Some(19), &filled)?);
            from = until;
        }
        ensure!(blocks.len() == starts.len(), "the blocks of the texts do not fit");
        self.add("text", BLOCK, Packing::Zstd, bytes, blocks);
        Ok(starts)
    }

    /// The word lists of one index. `kind` begins the names of their parts, `number` gives the number
    /// of a row, `count` is the number of all.
    fn words(&mut self, kind: &str, index: &str, columns: &[&str], number: impl Fn(i64) -> u32 + Sync, count: u32) -> Result<()> {
        let (mut from, mut keep) = (0, 0);
        if let Some(base) = self.base {
            let (version, layers) = (&base.version, base.version.layers(kind));
            let size = |k: usize| version.find(&format!("{kind}lists-{k}")).map_or(0, |p| version.head.parts[p].bytes);
            from = if kind.is_empty() { version.head.passages } else { version.head.documents };
            keep = layers.len();
            if (1..keep).map(size).sum::<u64>() * 10 > size(0) {
                (from, keep) = (0, 0);
            } else if keep > LAYERS {
                (from, keep) = (layers[1].1, 1);
            }
        }
        for k in 0..keep {
            self.keep(&format!("{kind}dictionary-{k}"))?;
            self.keep(&format!("{kind}lists-{k}"))?;
        }
        if from == count && keep > 0 {
            return Ok(());
        }
        let layer = self.layer(index, columns, number, from)?;
        let block = if kind.is_empty() { LISTS_BLOCK } else { words::BLOCK };
        let (dictionary, lists) = (format!("{kind}dictionary-{keep}"), format!("{kind}lists-{keep}"));
        let bytes = layer.dictionary.iter().map(|b| b.len() as u64).sum();
        let blocks = self.writer.put(Some(19), &layer.dictionary)?;
        self.add(&dictionary, words::BLOCK, Packing::Zstd, bytes, blocks).first = from;
        self.dictionaries.push((dictionary, layer.index()));
        let blocks = self.writer.put(Some(19), &layer.lists.chunks(block).collect::<Vec<_>>())?;
        self.add(&lists, block, Packing::Zstd, layer.lists.len() as u64, blocks).first = from;
        Ok(())
    }

    /// Reads a word index side by side, in stretches of its words, for the rows numbered from `from`.
    fn layer(&self, index: &str, columns: &[&str], number: impl Fn(i64) -> u32 + Sync, from: u32) -> Result<Layer> {
        let mut cuts: Vec<String> = Vec::new();
        {
            // Words, some shortened, after one byte that says which index of FTS5 they are of.
            let db = self.source.connect()?;
            let mut terms = db.prepare(&format!("SELECT term FROM {index}_idx ORDER BY term"))?;
            let terms: Vec<Vec<u8>> = terms.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
            for term in terms.iter().skip(1).step_by((terms.len() / 256).max(1)) {
                let whole = term.get(1..).unwrap_or_default().utf8_chunks().next().map_or("", |c| c.valid());
                if cuts.last().is_none_or(|c| c.as_str() < whole) {
                    cuts.push(whole.into());
                }
            }
        }
        let stretch = |k: usize| -> Result<Layer> {
            self.writer.go()?;
            let db = self.source.connect()?;
            db.execute_batch(&format!("CREATE VIRTUAL TABLE temp.word USING fts5vocab(main, {index}, instance)"))?;
            let (start, end) = (k.checked_sub(1).map(|k| &cuts[k]), cuts.get(k));
            let mut st = db.prepare(&format!(
                "SELECT term, doc, col FROM temp.word WHERE term >= ?1 {}",
                if end.is_some() { "AND term < ?2" } else { "AND ?2 IS NULL" }
            ))?;
            let mut rows = st.query((start.map_or("", |s| s), end))?;
            let (mut layer, mut word, mut found) = (Layer::default(), Vec::new(), vec![Vec::<(u32, u32)>::new(); columns.len()]);
            let mut close = |word: &[u8], found: &mut Vec<Vec<(u32, u32)>>| {
                for (column, found) in found.iter_mut().enumerate().filter(|(_, f)| !f.is_empty()) {
                    found.sort_unstable();
                    layer.add((word, column as u8), from, found);
                    found.clear();
                }
            };
            let (mut last, mut own) = (None, NONE);
            while let Some(r) = rows.next()? {
                let term = r.get_ref(0)?.as_bytes()?;
                if term != word {
                    close(&word, &mut found);
                    word.clear();
                    word.extend(term);
                    last = None;
                }
                let id: i64 = r.get(1)?;
                if last != Some(id) {
                    (last, own) = (Some(id), number(id));
                }
                if own == NONE || own < from {
                    continue;
                }
                let name = r.get_ref(2)?.as_str()?;
                let Some(column) = columns.iter().position(|c| *c == name) else { bail!("unknown column {name}") };
                match found[column].last_mut() {
                    Some(f) if f.0 == own => f.1 += 1,
                    _ => found[column].push((own, 1)),
                }
            }
            close(&word, &mut found);
            Ok(layer)
        };
        let layers: Vec<Layer> = (0..cuts.len() + 1).into_par_iter().with_max_len(1).map(stretch).collect::<Result<_>>()?;
        let mut all = Layer::default();
        layers.into_iter().for_each(|l| all.join(l));
        Ok(all)
    }

    fn first(&mut self, first: &First) -> Result<()> {
        let (mut sections, mut blocks, mut bytes) = (Vec::new(), Vec::new(), 0);
        for (name, section) in first.sections() {
            sections.push(Section { name, block: blocks.len() as u32, bytes: section.len() as u64 });
            blocks.extend(self.writer.put(Some(19), &section.chunks(first::BLOCK).collect::<Vec<_>>())?);
            bytes += section.len() as u64;
        }
        self.add("first", first::BLOCK, Packing::Zstd, bytes, blocks).sections = sections;
        Ok(())
    }
}
