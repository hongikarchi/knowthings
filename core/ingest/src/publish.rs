//! Stage and verify on the destination volume. Only the pointer and keeper index change.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use tempfile::{NamedTempFile, TempPath};

pub(crate) fn fingerprint(path: &Path, mut output: impl Write, gate: &Mutex<bool>) -> Result<sha2::digest::Output<Sha256>> {
    let mut source = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buf = vec![0; 1024 * 1024];
    loop {
        ensure!(!*gate.lock().unwrap(), "stopped");
        let n = source.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
        output.write_all(&buf[..n])?;
    }
    Ok(hash.finalize())
}

fn hash(path: &Path, output: impl Write, gate: &Mutex<bool>) -> Result<String> {
    Ok(format!("{:x}", fingerprint(path, output, gate)?))
}

fn stage(source: &Path, folder: &Path, gate: &Mutex<bool>) -> Result<(TempPath, String)> {
    let mut copy = NamedTempFile::new_in(folder)?;
    let digest = hash(source, &mut copy, gate)?;
    copy.as_file().sync_all()?;
    let path = copy.into_temp_path();
    ensure!(hash(&path, io::sink(), gate)? == digest, "copy failed verification");
    Ok((path, digest))
}

const BLOCK: usize = 65536;
const INDEX: &str = "pack-index.json";
type Index = HashMap<String, (String, u64, usize)>;

#[derive(Serialize, Deserialize)]
struct Manifest {
    sha256: String,
    size: u64,
    blocks: Vec<(String, String, u64, usize)>,
}

fn stage_json(folder: &Path, value: &impl Serialize) -> Result<TempPath> {
    let mut file = NamedTempFile::new_in(folder)?;
    file.write_all(&serde_json::to_vec(value)?)?;
    file.as_file().sync_all()?;
    Ok(file.into_temp_path())
}

struct Packs {
    files: Vec<(TempPath, PathBuf)>,
    index: TempPath,
}

impl Packs {
    fn persist(self, folder: &Path) -> Result<()> {
        for (file, path) in self.files {
            file.persist_noclobber(path)?;
        }
        self.index.persist(folder.join(INDEX))?;
        Ok(())
    }
}

// One index across all generations, so a reverted block needs no new frame
// and publishing never has to fetch every earlier manifest from the share.
fn packs(folder: &Path, sources: &[(&Path, &str, &str)], gate: &Mutex<bool>) -> Result<Packs> {
    let mut index: Index = match fs::read(folder.join(INDEX)) {
        Ok(bytes) => serde_json::from_slice(&bytes)?,
        Err(e) if e.kind() == io::ErrorKind::NotFound => Index::new(),
        Err(e) => return Err(e.into()),
    };
    let id = SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos().to_string();
    let mut pack = BufWriter::with_capacity(1024 * 1024, NamedTempFile::new_in(folder)?);
    let mut offset = 0;
    let mut files = Vec::new();
    let mut compressor = zstd::bulk::Compressor::new(3)?;
    let mut block = vec![0; BLOCK];
    for &(source, name, sha256) in sources {
        let path = folder.join(format!("{name}.blocks.json"));
        if path.try_exists()? {
            let manifest: Manifest = serde_json::from_slice(&fs::read(path)?)?;
            ensure!(manifest.sha256 == sha256, "wrong manifest");
            continue;
        }
        let mut reader = BufReader::with_capacity(1024 * 1024, File::open(source)?);
        let size = reader.get_ref().metadata()?.len();
        let mut blocks = Vec::new();
        let mut hash = Sha256::new();
        for start in (0..size).step_by(BLOCK) {
            ensure!(!*gate.lock().unwrap(), "stopped");
            let bytes = &mut block[..(size - start).min(BLOCK as u64) as usize];
            reader.read_exact(bytes)?;
            hash.update(&*bytes);
            let key = format!("{:x}", Sha256::digest(&*bytes));
            if !index.contains_key(&key) {
                let frame = compressor.compress(bytes)?;
                pack.write_all(&frame)?;
                index.insert(key.clone(), (id.clone(), offset, frame.len()));
                offset += frame.len() as u64;
            }
            let (pack_id, pos, len) = index[&key].clone();
            blocks.push((key, pack_id, pos, len));
        }
        ensure!(format!("{:x}", hash.finalize()) == sha256, "source changed during packing");
        let manifest = Manifest { sha256: sha256.into(), size, blocks };
        files.push((stage_json(folder, &manifest)?, path));
    }
    if offset > 0 {
        pack.flush()?;
        let file = pack.into_inner()?;
        file.as_file().sync_all()?;
        files.insert(0, (file.into_temp_path(), folder.join(format!("pack-{id}.zst"))));
    }
    Ok(Packs { files, index: stage_json(folder, &index)? })
}

pub fn published_name(file: &serde_json::Value) -> Result<&str> {
    let name = file["name"].as_str().context("no_database")?;
    ensure!(
        name.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_' || c == '-')
            && name.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)),
        "no_database"
    );
    Ok(name)
}

pub fn pack_current(folder: &Path) -> Result<()> {
    let text = fs::read_to_string(folder.join("current.json"))?;
    let pointer: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))?;
    let published = |kind: &str| -> Result<_> {
        let file = &pointer[kind];
        let name = published_name(file)?;
        Ok((folder.join(name), name, file["sha256"].as_str().context("missing SHA-256")?))
    };
    let (db, name, hash) = published("database")?;
    let (model, model_name, model_hash) = published("model")?;
    packs(folder, &[(&db, name, hash), (&model, model_name, model_hash)], &Mutex::new(false))?.persist(folder)
}

// Offline maintenance only. A sleeping reader may still hold a historical manifest.
pub fn prune_packs(folder: &Path) -> Result<()> {
    ensure!(folder.join("current.json").is_file(), "missing current.json");
    let mut index = Index::new();
    let mut keep = HashSet::new();
    let mut packs = Vec::new();
    for entry in fs::read_dir(folder)? {
        let path = entry?.path();
        let name = path.file_name().unwrap().to_string_lossy();
        if name.ends_with(".blocks.json") {
            let manifest: Manifest = serde_json::from_slice(&fs::read(path)?)?;
            for (hash, id, offset, len) in manifest.blocks {
                keep.insert(id.clone());
                index.insert(hash, (id, offset, len));
            }
        } else if let Some(id) = name.strip_prefix("pack-").and_then(|s| s.strip_suffix(".zst"))
            && !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit())
        {
            packs.push((id.to_owned(), path));
        }
    }
    stage_json(folder, &index)?.persist(folder.join(INDEX))?;
    for (id, path) in packs {
        if !keep.contains(&id) {
            fs::remove_file(path)?;
        }
    }
    Ok(())
}

pub fn publish(db: &Path, model: &Path, folder: &Path, gate: &Mutex<bool>) -> Result<String> {
    ensure!(!folder.as_os_str().is_empty(), "missing publication folder");
    fs::create_dir_all(folder)?;
    let model_hash = hash(model, io::sink(), gate)?;
    let model_name = format!("model-{model_hash}.onnx");
    let destination = folder.join(&model_name);
    let new_model = if destination.try_exists()? {
        ensure!(hash(&destination, io::sink(), gate)? == model_hash, "bad published model");
        None
    } else {
        let (path, digest) = stage(model, folder, gate)?;
        ensure!(digest == model_hash, "model changed during publication");
        Some(path)
    };
    let (database, db_hash) = stage(db, folder, gate)?;
    let version = SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos();
    let name = format!("database-{version}.sqlite");
    let packs = packs(folder, &[(db, &name, &db_hash), (model, &model_name, &model_hash)], gate)?;
    let pointer = stage_json(
        folder,
        &json!({
            "database": {"name": name, "sha256": db_hash},
            "model": {"name": model_name, "sha256": model_hash}
        }),
    )?;

    // A stop wins before this section, or finds the completed run afterwards.
    let mut closed = gate.lock().unwrap();
    ensure!(!*closed, "stopped");
    if let Some(path) = new_model {
        path.persist_noclobber(destination)?;
    }
    database.persist_noclobber(folder.join(&name))?;
    packs.persist(folder)?;
    pointer.persist(folder.join("current.json"))?;
    *closed = true;
    Ok(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::{Connection, OpenFlags};

    #[test]
    fn backfills_once_and_reuses_frames_across_versions() -> Result<()> {
        let scratch = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.scratch");
        fs::create_dir_all(&scratch)?;
        let dir = tempfile::tempdir_in(scratch)?;
        let folder = dir.path();
        let db = folder.join("seed.sqlite");
        let model = folder.join("seed.onnx");
        let current = folder.join("current.json");
        let seed = [vec![1; BLOCK], vec![2; BLOCK], vec![1; BLOCK], vec![3; 19]].concat();
        fs::write(&db, &seed)?;
        fs::write(&model, b"model")?;
        let pointer = json!({
            "database": {"name": "seed.sqlite", "sha256": format!("{:x}", Sha256::digest(&seed))},
            "model": {"name": "seed.onnx", "sha256": format!("{:x}", Sha256::digest(b"model"))}
        }).to_string();
        fs::write(&current, &pointer)?;
        pack_current(folder)?;
        pack_current(folder)?;
        assert_eq!(fs::read_to_string(&current)?, pointer);
        let manifest = |name: &str| -> Result<Manifest> {
            Ok(serde_json::from_slice(&fs::read(folder.join(format!("{name}.blocks.json")))?)?)
        };
        let first = manifest("seed.sqlite")?;
        assert_eq!(first.blocks[0], first.blocks[2]);
        assert_eq!(first.size, seed.len() as u64);
        for ((hash, id, offset, len), bytes) in first.blocks.iter().zip(seed.chunks(BLOCK)) {
            let pack = fs::read(folder.join(format!("pack-{id}.zst")))?;
            assert_eq!(zstd::bulk::decompress(&pack[*offset as usize..][..*len], BLOCK)?, bytes);
            assert_eq!(*hash, format!("{:x}", Sha256::digest(bytes)));
        }
        let work = folder.join("work.sqlite");
        let mut changed = seed.clone();
        changed[BLOCK] = 4;
        fs::write(&work, changed)?;
        let second = manifest(&publish(&work, &model, folder, &Mutex::new(false))?)?;
        assert_eq!(second.blocks[0], first.blocks[0]);
        assert_ne!(second.blocks[1].1, first.blocks[1].1);
        fs::write(&work, seed)?;
        let third = manifest(&publish(&work, &model, folder, &Mutex::new(false))?)?;
        assert_eq!(third.blocks, first.blocks);
        let orphan = folder.join("pack-0.zst");
        fs::write(&orphan, b"orphan")?;
        prune_packs(folder)?;
        assert!(!orphan.exists());
        assert!(folder.join(format!("pack-{}.zst", second.blocks[1].1)).is_file());
        Ok(())
    }

    #[test]
    fn switches_only_checked_versions_while_a_reader_keeps_the_old_one() -> Result<()> {
        let scratch = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.scratch");
        fs::create_dir_all(&scratch)?;
        let dir = tempfile::tempdir_in(scratch)?;
        let db = dir.path().join("local.sqlite");
        let model = dir.path().join("local.onnx");
        let folder = dir.path().join("published");
        let current = folder.join("current.json");
        fs::write(&model, b"test model")?;
        Connection::open(&db)?.execute_batch("PRAGMA user_version=1")?;
        let gate = Mutex::new(false);
        let old = publish(&db, &model, &folder, &gate)?;
        assert!(*gate.lock().unwrap());
        let reader = Connection::open_with_flags(folder.join(&old), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let first = fs::read(&current)?;
        Connection::open(&db)?.execute_batch("PRAGMA user_version=2")?;
        assert!(publish(&db, &model, &folder, &Mutex::new(true)).is_err());
        assert_eq!(fs::read(&current)?, first);

        let new = publish(&db, &model, &folder, &Mutex::new(false))?;
        assert_ne!(new, old);
        assert_eq!(reader.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))?, 1);
        let second = fs::read(&current)?;
        let pointer: serde_json::Value = serde_json::from_slice(&second)?;
        assert_eq!(pointer["database"]["name"], new);
        assert_eq!(pointer["database"]["sha256"], format!("{:x}", Sha256::digest(fs::read(&db)?)));
        assert!(folder.join(format!("{new}.blocks.json")).is_file());

        // Simulate external damage. Never replace an immutable file, even to repair it.
        let damaged = folder.join(pointer["model"]["name"].as_str().unwrap());
        fs::write(&damaged, b"bad")?;
        assert!(publish(&db, &model, &folder, &Mutex::new(false)).is_err());
        assert_eq!(fs::read(damaged)?, b"bad");
        assert_eq!(fs::read(current)?, second);
        Ok(())
    }
}
