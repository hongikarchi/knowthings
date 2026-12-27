//! The version file: what parts there are, and where each of their blocks lies.

use std::ops::Range;

use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const ROW: usize = 28;

pub type Hash = [u8; 16];

/// Of the stored bytes.
pub fn hash(bytes: &[u8]) -> Hash {
    Sha256::digest(bytes)[..16].try_into().unwrap()
}

/// A block as it is stored: its place in a pack.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Block {
    pub hash: Hash,
    pub pack: u32,
    pub offset: u64,
    pub length: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Head {
    pub built_at: String,
    pub read_up_to: String,
    pub archive_root: String,
    pub analyzer: MadeBy,
    pub vectors: String,
    pub passages: u32,
    pub texts: u32,
    pub documents: u32,
    pub parts: Vec<Part>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct MadeBy {
    pub version: String,
    pub settings: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Part {
    pub name: String,
    pub form: u32,
    pub required: bool,
    pub kept: bool,
    pub packing: Packing,
    pub block: u32,
    pub bytes: u64,
    pub blocks: u32,
    #[serde(default)]
    pub first: u32,
    #[serde(default)]
    pub sections: Vec<Section>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Packing {
    Raw,
    Zstd,
    #[serde(other)]
    Unknown,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Section {
    pub name: String,
    pub block: u32,
    pub bytes: u64,
}

/// Parts that this program knows, all in their first form. Layers follow their name with a number.
const KNOWN: [&str; 11] = [
    "first", "passage-bytes", "catalogue", "high", "scale", "dictionary-", "lists-", "names-dictionary-", "names-lists-",
    "low", "text",
];

#[derive(Clone, Debug)]
pub struct Version {
    pub head: Head,
    pub blocks: Vec<Block>,
    /// The first block of each part, and the number of all.
    starts: Vec<usize>,
}

impl Version {
    pub fn new(head: Head, blocks: Vec<Block>) -> Result<Version> {
        let mut starts = vec![0];
        starts.extend(head.parts.iter().scan(0, |at, p| {
            *at += p.blocks as usize;
            Some(*at)
        }));
        ensure!(starts.last() == Some(&blocks.len()), "bad version file");
        for part in head.parts.iter().filter(|p| p.required) {
            let known = part.name == "groups" || KNOWN.iter().any(|k| part.name == *k || k.ends_with('-') && part.name.starts_with(k));
            ensure!(known && part.form == 1, "part {} is of a later form", part.name);
        }
        Ok(Version { head, blocks, starts })
    }

    pub fn read(bytes: &[u8]) -> Result<Version> {
        let (length, rest) = bytes.split_first_chunk().context("bad version file")?;
        let (head, rows) = rest.split_at_checked(u32::from_le_bytes(*length) as usize).context("bad version file")?;
        ensure!(rows.len() % ROW == 0, "bad version file");
        let blocks = rows.as_chunks::<ROW>().0.iter().map(|r| {
            // Five and three bytes, widened with zeros.
            let wide = |from: usize, n: usize| (0..n).fold(0u64, |v, i| v | (r[from + i] as u64) << (8 * i));
            Block {
                hash: r[..16].try_into().unwrap(),
                pack: wide(16, 4) as u32,
                offset: wide(20, 5),
                length: wide(25, 3) as u32,
            }
        });
        Version::new(serde_json::from_slice(head).context("bad version file")?, blocks.collect())
    }

    pub fn write(&self) -> Result<Vec<u8>> {
        let head = serde_json::to_vec(&self.head)?;
        let mut out = (head.len() as u32).to_le_bytes().to_vec();
        out.extend(head);
        for b in &self.blocks {
            ensure!(b.offset >> 40 == 0 && b.length >> 24 == 0, "block out of reach");
            out.extend(b.hash);
            out.extend(b.pack.to_le_bytes());
            out.extend(&b.offset.to_le_bytes()[..5]);
            out.extend(&b.length.to_le_bytes()[..3]);
        }
        Ok(out)
    }

    pub fn find(&self, name: &str) -> Option<usize> {
        self.head.parts.iter().position(|p| p.name == name)
    }

    pub fn part(&self, name: &str) -> Result<usize> {
        self.find(name).with_context(|| format!("no part {name}"))
    }

    /// Where the blocks of a part stand in `blocks`.
    pub fn range(&self, part: usize) -> Range<usize> {
        self.starts[part]..self.starts[part + 1]
    }

    pub fn of(&self, part: usize) -> &[Block] {
        &self.blocks[self.range(part)]
    }

    /// The layers of a kind of word list, `""` or `"names-"`: number, and first passage or document.
    pub fn layers(&self, kind: &str) -> Vec<(u32, u32)> {
        let prefix = format!("{kind}lists-");
        let layer = |p: &Part| Some((p.name.strip_prefix(&prefix)?.parse().ok()?, p.first));
        self.head.parts.iter().filter_map(layer).collect()
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub fn part(name: &str, blocks: u32) -> Part {
        Part {
            name: name.into(),
            form: 1,
            required: true,
            kept: true,
            packing: Packing::Raw,
            block: 10,
            bytes: 10 * blocks as u64,
            blocks,
            first: 0,
            sections: Vec::new(),
        }
    }

    pub fn head(parts: Vec<Part>) -> Head {
        Head {
            built_at: "now".into(),
            read_up_to: "2024-01-01".into(),
            archive_root: String::new(),
            analyzer: MadeBy { version: "1".into(), settings: "{}".into() },
            vectors: "v".into(),
            passages: 0,
            texts: 0,
            documents: 0,
            parts,
        }
    }

    #[test]
    fn a_version_file_comes_back_and_refuses_what_it_does_not_know() -> Result<()> {
        let block = |n: u8| Block { hash: [n; 16], pack: 7 + n as u32, offset: (1 << 39) + n as u64, length: (1 << 23) + n as u32 };
        let blocks: Vec<Block> = (0..4).map(block).collect();
        let version = Version::new(head(vec![part("first", 1), part("lists-2", 3)]), blocks.clone())?;
        let bytes = version.write()?;
        let again = Version::read(&bytes)?;
        assert_eq!((&again.head, &again.blocks), (&version.head, &blocks));
        assert_eq!((again.of(1), again.part("lists-2")?), (&blocks[1..], 1));
        assert_eq!((again.layers(""), again.layers("names-")), (vec![(2, 0)], vec![]));
        assert!(Version::read(&bytes[..bytes.len() - 1]).is_err() && Version::read(&bytes[..bytes.len() - ROW]).is_err());

        let with = |part: Part| Version::new(head(vec![part]), vec![]).is_ok();
        let (later, other) = (Part { form: 2, ..part("low", 0) }, part("later", 0));
        assert!(!with(later.clone()) && !with(other.clone()));
        assert!(with(Part { required: false, ..later }) && with(Part { required: false, ..other }));
        let text = serde_json::to_string(&part("later", 0))?.replace("raw", "new").replace("\"form\"", "\"more\":1,\"form\"");
        assert_eq!(serde_json::from_str::<Part>(&text)?.packing, Packing::Unknown);
        Ok(())
    }
}
