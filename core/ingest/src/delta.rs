use std::collections::{BTreeSet, HashMap};
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::sync::Mutex;

use anyhow::{Result, ensure};
use rusqlite::Connection;
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::reuse::KINDS;
use crate::walk::{Scan, extension};

#[derive(Default, Serialize)]
pub struct Plan {
    pub dry_run: bool,
    #[serde(skip)]
    pub added: Vec<String>,
    pub skipped_folders: usize,
    pub changed: Vec<String>,
    pub retry: Vec<String>,
    pub moved: Vec<Move>,
    pub removed: BTreeSet<String>,
    pub minutes: usize,
    #[serde(skip)]
    pub adopt: Vec<String>,
}

#[derive(Serialize)]
pub struct Move {
    pub from: String,
    pub to: String,
}

impl Plan {
    // A multi-million-path JSON line can exceed the server's string limit.
    pub fn report(&self) -> serde_json::Value {
        let mut report = serde_json::json!(self);
        let added = if self.added.len() > 100_000 {
            report["added_count"] = self.added.len().into();
            &self.added[..1000]
        } else {
            &self.added[..]
        };
        report["added"] = serde_json::json!(added);
        report
    }

    pub fn count(&self) -> usize {
        self.added.len() + self.changed.len() + self.retry.len() + self.removed.len() + self.moved.len()
    }
}

// Only files the extractor read get a baseline. Never open the archive's
// photographs and models just to fingerprint them.
pub fn digest(path: &Path, gate: &Mutex<bool>) -> Result<Vec<u8>> {
    let (mut file, mut hash, mut part) = (File::open(path)?, Sha256::new(), vec![0; 1024 * 1024]);
    loop {
        ensure!(!*gate.lock().unwrap(), "stopped");
        match file.read(&mut part)? {
            0 => return Ok(hash.finalize().to_vec()),
            n => hash.update(&part[..n]),
        }
    }
}

pub fn compare(db: &Connection, scan: &Scan, dry_run: bool, gate: &Mutex<bool>) -> Result<Plan> {
    let mut plan = Plan { dry_run, skipped_folders: scan.skipped.len(), ..Plan::default() };
    let mut added: BTreeSet<_> = scan.files.keys().map(String::as_str).collect();
    let mut missing = HashMap::<u64, HashMap<Vec<u8>, Vec<String>>>::new();
    // A failed file with a row in the cache has failed twice (update.rs). Leave it until it changes.
    let mut stmt = db.prepare(
        "SELECT path,size_bytes,modified_at,state,hash,reason IS 'error' AND f.file_id IS NULL
         FROM file LEFT JOIN fingerprint f USING(file_id)",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let path = row.get_ref(0)?.as_str()?;
        let size: u64 = row.get(1)?;
        let modified = row.get_ref(2)?.as_str()?;
        if !added.remove(path) {
            if scan.sources.iter().any(|(prefix, _)| path.starts_with(prefix))
                && !scan.skipped.iter().any(|prefix| path.starts_with(prefix))
            {
                plan.removed.insert(path.into());
                if let Some(hash) = row.get::<_, Option<Vec<u8>>>(4)? {
                    missing.entry(size).or_default().entry(hash).or_default().push(path.into());
                }
            }
            continue;
        }
        let e = &scan.files[path];
        if e.size == size && e.modified == modified {
            if row.get(5)? {
                plan.retry.push(path.into());
            }
            continue;
        }
        // ADR-011 used the corpus time and zero bytes as placeholders.
        if size == 0
            && chrono::DateTime::parse_from_rfc3339(&e.modified)? <= chrono::DateTime::parse_from_rfc3339(modified)?
        {
            if row.get_ref(3)?.as_str()? == "read" {
                plan.adopt.push(path.into());
            } else {
                plan.retry.push(path.into());
            }
        } else {
            plan.changed.push(path.into());
        }
    }
    let folded: BTreeSet<_> = plan.removed.iter().map(|p| p.to_lowercase()).collect();
    let mut case_changes = 0;
    for path in added {
        ensure!(!*gate.lock().unwrap(), "stopped");
        if !folded.is_empty() && folded.contains(&path.to_lowercase()) {
            case_changes += 1;
        }
        if let Some(group) = missing.get_mut(&scan.files[path].size)
            && let Ok(hash) = digest(&scan.original(path), gate)
            && let Some(old) = group.get_mut(&hash).and_then(Vec::pop)
        {
            plan.removed.remove(&old);
            plan.moved.push(Move { from: old, to: path.into() });
        } else {
            plan.added.push(path.into());
        }
    }
    // Local sample: about 0.4 s per small document including vectors,
    // plus checks and publication. Allow for larger files on a slow share.
    let mut seconds = 40.;
    let mut readable = 0;
    for path in plan.added.iter().chain(&plan.changed).chain(&plan.retry) {
        seconds += if KINDS.contains(&extension(Path::new(path)).as_str()) {
            readable += 1;
            0.4 + scan.files[path].size as f64 / 10_000_000.
        } else {
            0.003
        };
    }
    plan.minutes = (seconds / 60.).ceil() as usize;
    eprintln!("office files and drawings: {readable}, case changes: {case_changes}");
    Ok(plan)
}
