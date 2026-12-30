//! The packed parts of ADR-020: the files a reader's PC holds instead of the working database.
//! `contracts/parts.md` has their bytes, `contracts/parts.schema.json` the names.

use std::fs;
use std::io;
use std::path::Path;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub mod bytes;
pub mod catalogue;
pub mod codes;
mod disk;
pub mod first;
pub mod folder;
pub mod groups;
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

impl ModelFile {
    pub fn of(file: &Path) -> io::Result<ModelFile> {
        let bytes = fs::read(file)?;
        let name = file.file_name().unwrap_or_default().to_string_lossy().into();
        Ok(ModelFile { name, size: bytes.len() as u64, sha256: hex(&bytes) })
    }

    /// The name of the model itself: a name that ends in `.zst` is that of its packed form.
    pub fn unpacked(&self) -> &str {
        self.name.strip_suffix(".zst").unwrap_or(&self.name)
    }
}

/// Why a version cannot be received or read.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Trouble {
    NoServer,
    /// The folder is there, but holds no parts yet.
    Unpublished,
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
            Trouble::Unpublished => "unpublished",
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

/// Whether a file of the folder is truly not there. A lost share gives the same `ErrorKind`.
pub(crate) fn missing(folder: &Path, error: &io::Error) -> bool {
    // no such file, no such path
    matches!(error.raw_os_error(), Some(2 | 3)) && fs::read_dir(folder).is_ok()
}

/// The pointer in a publication folder.
pub fn read_pointer(folder: &Path) -> Result<Pointer, Trouble> {
    let bytes = fs::read(folder.join(POINTER)).map_err(|e| if missing(folder, &e) { Trouble::Unpublished } else { Trouble::NoServer })?;
    let pointer: Option<Pointer> = serde_json::from_slice(&bytes).ok();
    pointer.filter(|p| plain(&p.version) && plain(&p.model.name)).ok_or(Trouble::Damaged)
}
