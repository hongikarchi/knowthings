//! Word lists: for each word the passages, or documents, it stands in, and how often.

use std::ops::Range;

use anyhow::{Context, Result};

use crate::bytes::{Reader, put};

/// The most a block of a dictionary holds before packing, but for a single longer entry.
pub const BLOCK: usize = 16384;

/// A word and its column (`contracts/parts.md`).
pub type Word = (Vec<u8>, u8);

/// One layer: its dictionary in blocks, with the first word of each, and the lists end to end.
#[derive(Default)]
pub struct Layer {
    pub dictionary: Vec<Vec<u8>>,
    firsts: Vec<(Word, u64)>,
    pub lists: Vec<u8>,
    last: Vec<u8>,
}

impl Layer {
    /// The next word, with (number, count) in ascending order of the numbers. They count from
    /// `first`, the first number of the layer.
    pub fn add(&mut self, (word, column): (&[u8], u8), first: u32, found: &[(u32, u32)]) {
        let (start, mut last) = (self.lists.len(), first);
        for &(number, count) in found {
            put(&mut self.lists, ((number - last) as u64) << 1 | (count == 1) as u64);
            if count != 1 {
                put(&mut self.lists, count as u64);
            }
            last = number;
        }
        let length = self.lists.len() - start;
        let entry = |shared: usize| {
            let mut e = vec![shared as u8];
            put(&mut e, ((word.len() - shared) as u64) << 2 | column as u64);
            e.extend(&word[shared..]);
            put(&mut e, found.len() as u64);
            put(&mut e, length as u64);
            e
        };
        let shared = self.last.iter().zip(word).take(255).take_while(|(a, b)| a == b).count();
        let e = entry(shared);
        match self.dictionary.last_mut().filter(|b| b.len() + e.len() <= BLOCK) {
            Some(block) => block.extend(e),
            None => {
                self.dictionary.push(entry(0));
                self.firsts.push(((word.to_vec(), column), start as u64));
            }
        }
        self.last.clear();
        self.last.extend(word);
    }

    /// Adds the words of `later`, which all come after its own.
    pub fn join(&mut self, later: Layer) {
        let start = self.lists.len() as u64;
        self.dictionary.extend(later.dictionary);
        self.firsts.extend(later.firsts.into_iter().map(|(word, at)| (word, at + start)));
        self.lists.extend(later.lists);
        self.last = later.last;
    }

    /// The section of `first` that leads to the blocks of the dictionary.
    pub fn index(&self) -> Vec<u8> {
        let (mut out, mut last) = (Vec::new(), 0);
        for ((word, column), start) in &self.firsts {
            put(&mut out, (word.len() as u64) << 2 | *column as u64);
            out.extend(word);
            put(&mut out, start - last);
            last = *start;
        }
        out
    }
}

/// The first word of each block of a dictionary, and where that word's list starts.
pub struct Index(Vec<(Word, u64)>);

/// Where a word's list lies in the lists of its layer.
#[derive(Debug, PartialEq)]
pub struct Found {
    pub passages: u32,
    pub list: Range<u64>,
}

impl Index {
    pub fn read(section: &[u8]) -> Result<Index> {
        let (mut r, mut start, mut firsts) = (Reader(section), 0, Vec::new());
        while !r.0.is_empty() {
            let head = r.number()?;
            let word = r.take(head as usize >> 2)?.to_vec();
            start += r.number()?;
            firsts.push(((word, head as u8 & 3), start));
        }
        Ok(Index(firsts))
    }

    /// The block that would hold a word.
    pub fn block(&self, word: &[u8], column: u8) -> Option<usize> {
        self.0.partition_point(|((w, c), _)| (w.as_slice(), *c) <= (word, column)).checked_sub(1)
    }

    /// Looks a word up in the block that `block` named.
    pub fn look_up(&self, block: usize, bytes: &[u8], word: &[u8], column: u8) -> Result<Option<Found>> {
        let (mut r, mut start, mut last) = (Reader(bytes), self.0[block].1, Vec::new());
        while !r.0.is_empty() {
            let shared = r.byte()? as usize;
            let head = r.number()?;
            last.truncate(shared);
            last.extend(r.take(head as usize >> 2)?);
            let (passages, length) = (r.number()? as u32, r.number()?);
            match (last.as_slice(), head as u8 & 3).cmp(&(word, column)) {
                std::cmp::Ordering::Less => start += length,
                std::cmp::Ordering::Equal => return Ok(Some(Found { passages, list: start..start + length })),
                std::cmp::Ordering::Greater => break,
            }
        }
        Ok(None)
    }
}

/// Reads a list of the layer that starts at `first`: number and count.
pub fn read_list(list: &[u8], first: u32, mut take: impl FnMut(u32, u32)) -> Result<()> {
    let (mut r, mut number) = (Reader(list), first);
    while !r.0.is_empty() {
        let n = r.number()?;
        number = number.checked_add((n >> 1) as u32).context("bad word list")?;
        take(number, if n & 1 == 1 { 1 } else { r.number()? as u32 });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_are_found_again() -> Result<()> {
        // Enough words for several blocks, two columns, in two pieces.
        let words: Vec<Word> = (0..6000).flat_map(|i| (0..2).map(move |c| (format!("word {i:05}").into_bytes(), c))).collect();
        let list = |i: usize| -> Vec<(u32, u32)> { (0..1 + i as u32 % 5).map(|k| (100 + 300 * k + i as u32, 1 + k % 3)).collect() };
        let mut layer = Layer::default();
        for piece in [0..5000, 5000..words.len()] {
            let mut part = Layer::default();
            piece.for_each(|i| part.add((&words[i].0, words[i].1), 100, &list(i)));
            layer.join(part);
        }
        assert!(layer.dictionary.len() > 2 && layer.dictionary.iter().all(|b| b.len() <= BLOCK));
        let index = Index::read(&layer.index())?;
        assert_eq!(index.0, layer.firsts);
        for (i, (word, column)) in words.iter().enumerate() {
            let block = index.block(word, *column).unwrap();
            let found = index.look_up(block, &layer.dictionary[block], word, *column)?.unwrap();
            let mut back = Vec::new();
            read_list(&layer.lists[found.list.start as usize..found.list.end as usize], 100, |p, n| back.push((p, n)))?;
            assert_eq!((back.len(), &back), (found.passages as usize, &list(i)));
        }
        assert_eq!(index.block(b"a", 0), None);
        for absent in ["word", "word 00000", "word 049999", "z"] {
            let block = index.block(absent.as_bytes(), 3).unwrap_or(0);
            assert_eq!(index.look_up(block, &layer.dictionary[block], absent.as_bytes(), 3)?, None);
        }
        Ok(())
    }
}
