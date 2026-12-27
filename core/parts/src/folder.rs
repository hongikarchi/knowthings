//! The publication folder: its stored blocks, and the writing of new packs, versions and pointers.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread::sleep;
use std::time::Duration;

use anyhow::{Context, Error, Result, ensure};
use rayon::prelude::*;
use serde::Serialize;
use tempfile::{NamedTempFile, TempPath};

use crate::version::{Block, Hash, Packing, Version, hash};
use crate::{ModelFile, POINTER, Pointer, Trouble, disk, hex, missing, pack_name, read_pointer, version_name};

/// Unpacks a block of a part that is packed with zstd.
pub fn unpack(stored: &[u8]) -> Result<Vec<u8>> {
    let size = zstd::zstd_safe::get_frame_content_size(stored).ok().flatten().context("a block names no size")?;
    ensure!(size <= 1 << 24, "a block is too large");
    Ok(zstd::bulk::decompress(stored, size as usize)?)
}

pub struct Folder {
    path: PathBuf,
    packs: Mutex<HashMap<u32, Arc<File>>>,
}

impl Folder {
    pub fn new(path: &Path) -> Folder {
        Folder { path: path.into(), packs: Mutex::default() }
    }

    fn pack(&self, number: u32) -> io::Result<Arc<File>> {
        let mut packs = self.packs.lock().unwrap();
        if let Some(file) = packs.get(&number) {
            return Ok(file.clone());
        }
        let file = Arc::new(File::open(self.path.join(pack_name(number)))?);
        packs.insert(number, file.clone());
        Ok(file)
    }

    /// A block as it is stored, checked against its hash.
    pub fn stored(&self, block: &Block) -> Result<Vec<u8>> {
        let mut bytes = vec![0; block.length as usize];
        match disk::read(&*self.pack(block.pack)?, &mut bytes, block.offset) {
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => return Err(Trouble::Damaged.into()),
            done => done?,
        }
        ensure!(hash(&bytes) == block.hash, Trouble::Damaged);
        Ok(bytes)
    }

    /// A block of a part, unpacked.
    pub fn block(&self, version: &Version, part: usize, block: usize) -> Result<Vec<u8>> {
        let stored = self.stored(&version.of(part)[block])?;
        if version.head.parts[part].packing == Packing::Zstd { unpack(&stored) } else { Ok(stored) }
    }

    /// A whole part, unpacked.
    pub fn part(&self, version: &Version, part: usize) -> Result<Vec<u8>> {
        let blocks: Vec<Vec<u8>> = (0..version.of(part).len()).into_par_iter().map(|b| self.block(version, part, b)).collect::<Result<_>>()?;
        Ok(blocks.concat())
    }

    /// The version that the pointer names, or none when nothing is published.
    pub fn newest(&self) -> Result<Option<Version>> {
        let pointer = match read_pointer(&self.path) {
            Err(Trouble::Unpublished) => return Ok(None),
            pointer => pointer?,
        };
        let bytes = fs::read(self.path.join(version_name(&pointer.version)))?;
        ensure!(hex(&bytes) == pointer.sha256, Trouble::Damaged);
        Ok(Some(Version::read(&bytes)?))
    }

    /// Whether an error is about what the folder holds. After any other, as when the share is lost,
    /// nobody knows what is published.
    pub fn caused(&self, error: &Error) -> bool {
        let cause = error.root_cause();
        match cause.downcast_ref::<io::Error>() {
            Some(e) => missing(&self.path, e),
            None => !error.chain().any(|e| e.is::<rusqlite::Error>()) && cause.downcast_ref() != Some(&Trouble::NoServer),
        }
    }

    /// The number of the last pack or version in the folder.
    fn last_number(&self) -> Result<u32> {
        let mut last = 0;
        for entry in fs::read_dir(&self.path)? {
            let name = entry?.file_name();
            let name = name.to_string_lossy();
            let number = name.strip_suffix(".parts").or_else(|| name.strip_prefix("parts-")?.strip_suffix(".pack"));
            last = last.max(number.and_then(|n| n.parse().ok()).unwrap_or(0));
        }
        Ok(last)
    }
}

/// Writes one publication. Nothing of it can be seen before `publish`.
pub struct Writer<'a> {
    folder: &'a Folder,
    gate: &'a Mutex<bool>,
    known: HashMap<Hash, Block>,
    number: u32,
    pack: Option<(BufWriter<NamedTempFile>, Vec<Block>)>,
    done: Vec<(TempPath, PathBuf)>,
    pub written: u64,
}

impl<'a> Writer<'a> {
    /// `before` is the version whose blocks need not be written again.
    pub fn new(folder: &'a Folder, before: Option<&Version>, gate: &'a Mutex<bool>) -> Result<Writer<'a>> {
        let known = before.iter().flat_map(|v| &v.blocks).map(|b| (b.hash, *b)).collect();
        Ok(Writer { folder, gate, known, number: folder.last_number()? + 1, pack: None, done: Vec::new(), written: 0 })
    }

    pub fn go(&self) -> Result<()> {
        ensure!(!*self.gate.lock().unwrap(), "stopped");
        Ok(())
    }

    /// Packs blocks and stores those that are new. `level` is that of zstd, none for raw.
    pub fn put(&mut self, level: Option<i32>, blocks: &[impl AsRef<[u8]> + Sync]) -> Result<Vec<Block>> {
        let mut out = Vec::with_capacity(blocks.len());
        for some in blocks.chunks(256) {
            self.go()?;
            let pack = |block: &[u8]| -> Result<_> {
                let packed = level.map(|level| zstd::bulk::compress(block, level)).transpose()?;
                Ok((hash(packed.as_deref().unwrap_or(block)), packed))
            };
            let packed: Vec<(Hash, Option<Vec<u8>>)> = some.par_iter().map(|b| pack(b.as_ref())).collect::<Result<_>>()?;
            for (block, (hash, packed)) in some.iter().zip(packed) {
                out.push(self.store(hash, packed.as_deref().unwrap_or(block.as_ref()))?);
            }
        }
        Ok(out)
    }

    fn store(&mut self, hash: Hash, stored: &[u8]) -> Result<Block> {
        if let Some(block) = self.known.get(&hash) {
            return Ok(*block);
        }
        if self.pack.is_none() {
            self.pack = Some((BufWriter::with_capacity(1 << 20, NamedTempFile::new_in(&self.folder.path)?), Vec::new()));
        }
        let (file, blocks) = self.pack.as_mut().unwrap();
        let offset = blocks.last().map_or(0, |b| b.offset + b.length as u64);
        let block = Block { hash, pack: self.number, offset, length: stored.len() as u32 };
        file.write_all(stored)?;
        blocks.push(block);
        self.known.insert(hash, block);
        self.written += stored.len() as u64;
        Ok(block)
    }

    /// Ends the pack, and reads back what the folder holds of it. What follows goes into another.
    pub fn end_pack(&mut self) -> Result<()> {
        let Some((file, blocks)) = self.pack.take() else { return Ok(()) };
        let file = file.into_inner()?;
        file.as_file().sync_all()?;
        let path = file.into_temp_path();
        let written = File::open(&path)?;
        blocks.par_chunks(64).try_for_each(|some| -> Result<()> {
            self.go()?;
            let start = some[0].offset;
            let mut bytes = vec![0; some.iter().map(|b| b.length as usize).sum()];
            disk::read(&written, &mut bytes, start)?;
            let whole = |b: &Block| hash(&bytes[(b.offset - start) as usize..][..b.length as usize]) == b.hash;
            ensure!(some.iter().all(whole), "copy failed verification");
            Ok(())
        })?;
        self.done.push((path, self.folder.path.join(pack_name(self.number))));
        self.number += 1;
        Ok(())
    }

    /// Gives the packs their names, then writes the version and at last the pointer.
    pub fn publish(mut self, version: &Version, model: &ModelFile) -> Result<String> {
        self.end_pack()?;
        let name = self.number.to_string();
        let bytes = version.write()?;
        let file = self.stage(&bytes)?;
        let pointer = Pointer { version: name.clone(), sha256: hex(&bytes), model: model.clone() };
        let pointer = self.stage(&json(&pointer)?)?;
        // A stop wins before this section, or finds the completed run afterwards.
        let mut closed = self.gate.lock().unwrap();
        ensure!(!*closed, "stopped");
        for (file, path) in self.done {
            file.persist_noclobber(path)?;
        }
        file.persist_noclobber(self.folder.path.join(version_name(&name)))?;
        replace(pointer, &self.folder.path.join(POINTER))?;
        *closed = true;
        Ok(name)
    }

    fn stage(&self, bytes: &[u8]) -> Result<TempPath> {
        let mut file = NamedTempFile::new_in(&self.folder.path)?;
        file.write_all(bytes)?;
        file.as_file().sync_all()?;
        let path = file.into_temp_path();
        ensure!(fs::read(&path)? == bytes, "copy failed verification");
        Ok(path)
    }
}

fn json(value: &impl Serialize) -> Result<Vec<u8>> {
    Ok(serde_json::to_vec(value)?)
}

/// Windows refuses to replace a file for the moment in which a reader has it open.
fn replace(mut file: TempPath, path: &Path) -> Result<()> {
    let mut tries = 0;
    loop {
        match file.persist(path) {
            Err(e) if e.error.kind() == io::ErrorKind::PermissionDenied && tries < 50 => file = e.path,
            done => return Ok(done?),
        }
        tries += 1;
        sleep(Duration::from_millis(200));
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn a_lost_share_is_not_an_empty_folder() -> Result<()> {
        // No such share on this PC: Windows says so in the words of a file server out of reach.
        let lost = Folder::new(Path::new(r"\\127.0.0.1\knowthings-no-such-share"));
        let error = lost.newest().unwrap_err();
        assert!(!lost.caused(&error), "{error}");

        let dir = tempfile::tempdir()?;
        let there = Folder::new(dir.path());
        assert!(there.newest()?.is_none());
        let caused = |code: &i32| there.caused(&io::Error::from_raw_os_error(*code).into());
        assert!([2, 3].iter().all(caused));
        // The network path or name is not found, the network name is gone, access is denied.
        assert!(![53, 67, 64, 5].iter().any(caused));
        drop(dir);
        assert!(!there.caused(&io::Error::from_raw_os_error(3).into()));
        Ok(())
    }
}
