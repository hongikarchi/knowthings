//! The packed parts of ADR-020: the files a reader's PC holds instead of the working database.
//! `contracts/parts.md` has their bytes, `contracts/parts.schema.json` the names.

use std::fs;
use std::path::Path;

use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub mod bytes;
pub mod catalogue;
pub mod codes;
mod disk;
pub mod first;
pub mod folder;
mod groups;
pub mod make;
pub mod pages;
mod source;
pub mod store;
pub mod version;
pub mod words;

/// The file in the publication folder that names the newest version of the parts in this form.
pub const POINTER: &str = "parts-1.json";
pub const CATALOGUE_SQL: &str = include_str!("../../../contracts/catalogue.sql");

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Pointer {
    /// The version file is `<version>.parts`.
    pub version: String,
    /// Of the version file.
    pub sha256: String,
    pub model: ModelFile,
}

/// The meaning model the vectors were made with, in the form a reader runs.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ModelFile {
    pub name: String,
    pub size: u64,
    pub sha256: String,
}

/// Why a version cannot be received or read.
#[derive(Debug, PartialEq)]
pub enum Trouble {
    NoServer,
    /// Bytes that do not fit on the disk.
    NoSpace {
        missing: u64,
    },
    /// What the file server holds is not what the version names.
    Damaged,
}

impl std::fmt::Display for Trouble {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str(match self {
            Trouble::NoServer => "no_server",
            Trouble::NoSpace { .. } => "no_space",
            Trouble::Damaged => "damaged",
        })
    }
}

impl std::error::Error for Trouble {}

pub(crate) fn hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

/// A name that is a file's own and leads into no other folder.
fn plain(name: &str) -> bool {
    !name.starts_with('.') && !name.is_empty() && name.bytes().all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
}

pub(crate) fn version_name(version: &str) -> String {
    format!("{version}.parts")
}

pub(crate) fn pack_name(pack: u32) -> String {
    format!("parts-{pack}.pack")
}

pub fn read_pointer(folder: &Path) -> Result<Pointer> {
    let pointer: Pointer = serde_json::from_slice(&fs::read(folder.join(POINTER))?).context("bad pointer")?;
    ensure!(plain(&pointer.version) && plain(&pointer.model.name), "bad pointer");
    Ok(pointer)
}
