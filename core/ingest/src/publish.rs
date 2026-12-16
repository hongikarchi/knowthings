//! Stage and verify on the destination volume. Only the pointer is replaceable.

use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::Path;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{Result, ensure};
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
    let mut pointer = NamedTempFile::new_in(folder)?;
    serde_json::to_writer(
        &mut pointer,
        &json!({
            "database": {"name": name, "sha256": db_hash},
            "model": {"name": model_name, "sha256": model_hash}
        }),
    )?;
    pointer.as_file().sync_all()?;

    // A stop wins before this section, or finds the completed run afterwards.
    let mut closed = gate.lock().unwrap();
    ensure!(!*closed, "stopped");
    if let Some(path) = new_model {
        path.persist_noclobber(destination)?;
    }
    database.persist_noclobber(folder.join(&name))?;
    pointer.persist(folder.join("current.json"))?;
    *closed = true;
    Ok(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::{Connection, OpenFlags};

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
        assert_eq!(folder.read_dir()?.count(), 4);

        // Simulate external damage. Never replace an immutable file, even to repair it.
        let damaged = folder.join(pointer["model"]["name"].as_str().unwrap());
        fs::write(&damaged, b"bad")?;
        assert!(publish(&db, &model, &folder, &Mutex::new(false)).is_err());
        assert_eq!(fs::read(damaged)?, b"bad");
        assert_eq!(fs::read(current)?, second);
        Ok(())
    }
}
