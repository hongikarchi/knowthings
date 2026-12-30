//! The part `first`: what the search keeps in memory, but for the vectors.

use std::ops::Range;

use anyhow::{Context, Result, ensure};
use common::lists::Lists;
use common::model::DIMS;

use crate::bytes::{Reader, put, put_signed, u16s, u32s};
use crate::codes::CODE;
use crate::version::{Head, Part};

/// A section starts on a new block of this size.
pub const BLOCK: usize = 262_144;
/// Passages per piece of `words`.
const PIECE: usize = 131_072;

#[derive(Default, Debug, PartialEq, Clone)]
pub struct Documents {
    /// Its number in the texts.
    pub text: Vec<u32>,
    /// Its number in the catalogue, 0 for none.
    pub project: Vec<u32>,
    /// 0 when not known.
    pub year: Vec<u32>,
    /// The document that leads its copy group, itself when it does.
    pub copy: Vec<u32>,
    /// Decides between documents of equal score.
    pub order: Vec<u16>,
    pub live: Vec<bool>,
}

#[derive(Default)]
pub struct First {
    pub words: Vec<u16>,
    /// The passages of each text, in order.
    pub texts: Lists,
    pub documents: Documents,
    pub names_words: Vec<u32>,
    pub mean: Vec<f32>,
    /// Their codes, as `codes::split` takes them.
    pub centres: Vec<u8>,
    /// The first passage of each block of `text`.
    pub text_blocks: Vec<u32>,
    /// By name of the dictionary: the sections that `words::Index` reads.
    pub dictionaries: Vec<(String, Vec<u8>)>,
}

impl First {
    pub fn sections(&self) -> Vec<(String, Vec<u8>)> {
        let words = self.words.chunks(PIECE).flat_map(|piece| {
            let half = |shift: u16| piece.iter().map(move |w| (w >> shift) as u8);
            half(0).chain(half(8))
        });
        let (mut counts, mut runs, mut highest) = (Vec::new(), Vec::new(), -1);
        for t in 0..self.texts.rows() {
            let row = self.texts.row(t);
            put(&mut counts, row.len() as u64);
            let mut last = highest;
            for run in row.chunk_by(|a, b| a + 1 == *b) {
                put_signed(&mut runs, run[0] as i64 - last - 1);
                put(&mut runs, run.len() as u64);
                last = run[run.len() - 1] as i64;
                highest = highest.max(last);
            }
        }
        let (d, mut documents, mut last) = (&self.documents, Vec::new(), 0);
        for &text in &d.text {
            put_signed(&mut documents, text as i64 - last);
            last = text as i64;
        }
        d.project.iter().chain(&d.year).for_each(|n| put(&mut documents, *n as u64));
        d.copy.iter().enumerate().for_each(|(i, &c)| put(&mut documents, if c == i as u32 { 0 } else { 1 + c as u64 }));
        documents.extend(d.order.iter().flat_map(|n| n.to_le_bytes()));
        documents.extend(d.live.chunks(8).map(|c| c.iter().enumerate().fold(0, |b, (i, l)| b | (*l as u8) << i)));
        let mut names_words = Vec::new();
        self.names_words.iter().for_each(|n| put(&mut names_words, *n as u64));

        let mut all = vec![
            ("words".to_string(), words.collect()),
            ("text-counts".into(), counts),
            ("text-runs".into(), runs),
            ("documents".into(), documents),
            ("names-words".into(), names_words),
            ("mean".into(), self.mean.iter().flat_map(|x| x.to_le_bytes()).collect()),
            ("centres".into(), self.centres.clone()),
            ("text-blocks".into(), self.text_blocks.iter().flat_map(|x| x.to_le_bytes()).collect()),
        ];
        all.extend(self.dictionaries.iter().cloned());
        all
    }

    /// `section` gives a section by its name.
    pub fn read(head: &Head, mut section: impl FnMut(&str) -> Result<Vec<u8>>) -> Result<First> {
        let (passages, documents) = (head.passages as usize, head.documents as usize);
        let words = section("words")?;
        ensure!(words.len() == 2 * passages, "bad part first");
        let words = words.chunks(2 * PIECE).flat_map(|piece| {
            let (low, high) = piece.split_at(piece.len() / 2);
            low.iter().zip(high).map(|(l, h)| u16::from_le_bytes([*l, *h]))
        });

        let (counts, runs) = (section("text-counts")?, section("text-runs")?);
        let (mut counts, mut runs) = (Reader(&counts), Reader(&runs));
        let (mut texts, mut row, mut highest) = (Lists::default(), Vec::new(), -1);
        for _ in 0..head.texts {
            let (count, mut last) = (counts.number()? as usize, highest);
            row.clear();
            while row.len() < count {
                let first = last + 1 + runs.signed()?;
                last = first + runs.number()? as i64 - 1;
                ensure!(first >= 0 && last >= first && last < passages as i64, "bad part first");
                row.extend(first as u32..=last as u32);
                highest = highest.max(last);
            }
            texts.push(row.iter().copied());
        }

        let bytes = section("documents")?;
        let (mut r, mut last) = (Reader(&bytes), 0);
        let mut text = Vec::with_capacity(documents);
        for _ in 0..documents {
            last += r.signed()?;
            ensure!((0..head.texts as i64).contains(&last), "bad part first");
            text.push(last as u32);
        }
        let (project, year) = (r.numbers(documents)?, r.numbers(documents)?);
        let copy = r.numbers(documents)?.into_iter().enumerate().map(|(i, c)| if c == 0 { i as u32 } else { c - 1 }).collect();
        let order = u16s(r.take(2 * documents)?).collect();
        let live = r.take(documents.div_ceil(8))?;
        let documents_ = Documents { text, project, year, copy, order, live: (0..documents).map(|i| live[i / 8] >> (i % 8) & 1 == 1).collect() };

        let mean: Vec<f32> = section("mean")?.as_chunks().0.iter().map(|b| f32::from_le_bytes(*b)).collect();
        let centres = section("centres")?;
        ensure!(mean.len() == DIMS && centres.len() % CODE == 0, "bad part first");
        let dictionaries = head.parts.iter().filter(|p| p.name.contains("dictionary-"));
        Ok(First {
            words: words.collect(),
            texts,
            documents: documents_,
            names_words: Reader(&section("names-words")?).numbers(documents)?,
            mean,
            centres,
            text_blocks: u32s(&section("text-blocks")?).collect(),
            dictionaries: dictionaries.map(|p| Ok((p.name.clone(), section(&p.name)?))).collect::<Result<_>>()?,
        })
    }

    /// The passages of a document, in order.
    pub fn passages(&self, document: u32) -> &[u32] {
        self.texts.row(self.documents.text[document as usize] as usize)
    }

    pub fn dictionary(&self, name: &str) -> Result<&[u8]> {
        Ok(&self.dictionaries.iter().find(|(n, _)| n == name).with_context(|| format!("no section {name}"))?.1)
    }
}

/// The blocks of the part `first` that hold a section.
pub fn blocks(part: &Part, name: &str) -> Result<Range<usize>> {
    let section = part.sections.iter().find(|s| s.name == name).with_context(|| format!("no section {name}"))?;
    let from = section.block as usize;
    Ok(from..from + section.bytes.div_ceil(BLOCK as u64) as usize)
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;
    use crate::version::tests::{head, part};

    #[test]
    fn it_comes_back() -> Result<()> {
        let mut texts = Lists::default();
        for row in [&[0, 1, 2][..], &[1, 2, 3, 0, 1], &[5], &[4, 6, 7]] {
            texts.push(row.iter().copied());
        }
        let documents = Documents {
            text: vec![0, 3, 1, 1, 2, 0, 0, 0, 2],
            project: vec![1, 0, 700, 1, 2, 3, 4, 5, 6],
            year: vec![2024, 0, 1999, 0, 0, 0, 0, 0, 1],
            copy: vec![0, 1, 2, 2, 4, 0, 6, 7, 1],
            order: vec![65535, 0, 1, 2, 3, 4, 5, 6, 7],
            live: vec![true, false, true, true, true, true, false, true, true],
        };
        let passages = PIECE + 5;
        let first = First {
            words: (0..passages).map(|i| (i * 7 % 65536) as u16).collect(),
            texts,
            documents,
            names_words: (0..9).map(|i| i * 100).collect(),
            mean: (0..DIMS).map(|i| i as f32 / 3.0).collect(),
            centres: (0..3 * CODE).map(|i| i as u8).collect(),
            text_blocks: vec![0, 4],
            dictionaries: vec![("names-dictionary-0".into(), vec![1, 2])],
        };
        let sections: HashMap<String, Vec<u8>> = first.sections().into_iter().collect();
        assert_eq!(sections["text-counts"], [3, 5, 1, 3]);
        // 0..=2 after nothing; 1..=3 and 0..=1 after 2; 5 after 3; 4 and 6..=7 after 5.
        assert_eq!(sections["text-runs"], [0, 3, 3, 3, 7, 2, 2, 1, 3, 1, 2, 2]);
        let h = Head { passages: passages as u32, texts: 4, documents: 9, ..head(vec![part("names-dictionary-0", 0)]) };
        let again = First::read(&h, |name| sections.get(name).cloned().context("no section"))?;
        assert_eq!((&again.words, &again.documents, &again.names_words), (&first.words, &first.documents, &first.names_words));
        assert_eq!((&again.mean, &again.centres, &again.text_blocks), (&first.mean, &first.centres, &first.text_blocks));
        assert!((0..4).all(|t| again.texts.row(t) == first.texts.row(t)) && again.dictionaries == first.dictionaries);
        assert_eq!(crate::codes::split(&again.centres).2, &first.centres[3 * 256..]);
        Ok(())
    }
}
