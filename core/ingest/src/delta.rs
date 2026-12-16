use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use anyhow::{Result, ensure};
use rusqlite::Connection;
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::walk::{self, Scan};

#[derive(Default, Serialize)]
pub struct Plan {
    pub dry_run: bool,
    pub added: Vec<String>,
    pub changed: Vec<String>,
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
    pub fn count(&self) -> usize {
        self.added.len() + self.changed.len() + self.removed.len() + self.moved.len()
    }
}

// Only files the extractor read get a baseline. Never open the archive's
// photographs and models just to fingerprint them.
pub fn digest(path: &Path) -> Result<Vec<u8>> {
    let mut hash = Sha256::new();
    std::io::copy(&mut std::fs::File::open(path)?, &mut hash)?;
    Ok(hash.finalize().to_vec())
}

pub fn compare(db: &Connection, scan: &Scan, folders: &[PathBuf], dry_run: bool, gate: &Mutex<bool>) -> Result<Plan> {
    let prefixes = walk::prefixes(folders, &scan.root)?;
    let mut plan = Plan { dry_run, ..Plan::default() };
    let mut added: BTreeSet<_> = scan.files.keys().map(String::as_str).collect();
    let mut missing = HashMap::<u64, HashMap<Vec<u8>, Vec<String>>>::new();
    let mut stmt = db.prepare(
        "SELECT path,size_bytes,modified_at,state,hash FROM file LEFT JOIN fingerprint USING(file_id)",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let path = row.get_ref(0)?.as_str()?;
        let size: u64 = row.get(1)?;
        let modified = row.get_ref(2)?.as_str()?;
        if !added.remove(path) {
            if prefixes.iter().any(|p| path.starts_with(p)) {
                plan.removed.insert(path.into());
                if let Some(hash) = row.get::<_, Option<Vec<u8>>>(4)? {
                    missing.entry(size).or_default().entry(hash).or_default().push(path.into());
                }
            }
            continue;
        }
        let e = &scan.files[path];
        if e.size == size && e.modified == modified {
            continue;
        }
        // ADR-011 used the corpus time and zero bytes as placeholders.
        if size == 0
            && row.get_ref(3)?.as_str()? == "read"
            && chrono::DateTime::parse_from_rfc3339(&e.modified)? <= chrono::DateTime::parse_from_rfc3339(modified)?
        {
            plan.adopt.push(path.into());
        } else {
            plan.changed.push(path.into());
        }
    }
    for path in added {
        ensure!(!*gate.lock().unwrap(), "stopped");
        if let Some(group) = missing.get_mut(&scan.files[path].size)
            && let Ok(hash) = digest(&scan.root.join(path))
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
    for path in plan.added.iter().chain(&plan.changed) {
        let ext = Path::new(path).extension().unwrap_or_default().to_string_lossy().to_lowercase();
        seconds += match ext.as_str() {
            "pdf" | "docx" | "doc" | "hwp" | "hwpx" | "pptx" | "eml" | "xls" | "xlsx" | "dwg" => {
                0.4 + scan.files[path].size as f64 / 10_000_000.
            }
            _ => 0.003,
        };
    }
    plan.minutes = (seconds / 60.).ceil() as usize;
    Ok(plan)
}
