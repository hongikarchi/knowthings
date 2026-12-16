//! Read the directory metadata only. A failed listing must never look like a deletion.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf, absolute};
use std::sync::{LazyLock, Mutex};

use anyhow::{Context, Result, ensure};
use chrono::{DateTime, Utc};
use common::layout::{normalize_alias, stable_id};
use rayon::prelude::*;
use regex::Regex;
use rusqlite::{Connection, params};

use crate::bundle::is_resource_fork;

pub struct Scan {
    pub root: PathBuf,
    pub files: BTreeMap<String, Entry>,
    pub projects: BTreeSet<String>,
}

pub struct Entry {
    pub size: u64,
    pub modified: String,
    pub project: Option<String>,
}

fn slash(path: &Path) -> Result<String> {
    Ok(path.to_str().context("invalid path")?.replace('\\', "/"))
}

// The handover keys start with the share, not the server. A UNC share is itself
// a Windows path prefix, so parent() cannot walk up to the server.
fn root(folders: &[PathBuf]) -> Result<PathBuf> {
    let first = folders.first().context("no archive folders")?;
    if let Some(unc) = slash(first)?.strip_prefix("//") {
        let (server, _) = unc.split_once('/').context("missing share")?;
        ensure!(!matches!(server, "" | "." | "?"), "invalid server");
        return Ok(PathBuf::from(format!(r"\\{server}")));
    }
    first
        .ancestors()
        .skip(1)
        .find(|p| folders.iter().all(|f| f.starts_with(p)))
        .map(Path::to_owned)
        .context("no common archive root")
}

pub fn prefixes(folders: &[PathBuf], root: &Path) -> Result<Vec<String>> {
    let base = format!("{}/", slash(root)?.trim_end_matches('/'));
    folders
        .iter()
        .map(|folder| {
            let path = slash(&absolute(folder)?)?;
            let relative = path.strip_prefix(&base).context("different archive roots")?.trim_end_matches('/');
            ensure!(!relative.is_empty() && !is_resource_fork(relative), "invalid archive folder");
            Ok(format!("{relative}/"))
        })
        .collect()
}

static CODE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^([0-9]{2})(0[1-9]|1[0-2])(?:[0-9]{2})?[-_]").unwrap());

fn project(folder: &str) -> Option<&str> {
    let mut parts = folder.split('/');
    while let Some(part) = parts.next() {
        if part.eq_ignore_ascii_case("projects") {
            let group = parts.next()?;
            // YYMM-name folders can also be direct children of Projects.
            if CODE.is_match(group) && !group[5..].eq_ignore_ascii_case("project") {
                return Some(group);
            }
            return parts.next();
        }
        if CODE.is_match(part) || part.starts_with('#') {
            return Some(part);
        }
    }
    None
}

pub fn scan(folders: &[PathBuf], gate: &Mutex<bool>) -> Result<Scan> {
    let folders = folders.iter().map(absolute).collect::<std::io::Result<Vec<_>>>()?;
    let root = root(&folders)?;
    let paths = prefixes(&folders, &root)?;
    let result = Mutex::new(Scan { root: root.clone(), files: BTreeMap::new(), projects: BTreeSet::new() });
    // Bound simultaneous share calls independently of the CPU count.
    rayon::ThreadPoolBuilder::new().num_threads(8).build()?.install(|| {
        paths.par_iter().try_for_each(|prefix| visit(&root, prefix.trim_end_matches('/'), &result, gate))
    })?;
    Ok(result.into_inner().unwrap())
}

fn visit(root: &Path, folder: &str, result: &Mutex<Scan>, gate: &Mutex<bool>) -> Result<()> {
    ensure!(!*gate.lock().unwrap(), "stopped");
    let project = project(folder);
    let mut children = Vec::new();
    let mut files = Vec::new();
    for item in std::fs::read_dir(root.join(folder))? {
        let item = item?;
        let name = item.file_name().into_string().ok().context("invalid filename")?;
        if is_resource_fork(&name) {
            continue;
        }
        // On Windows this uses FindFirstFile/FindNextFile data without another share call.
        let meta = item.metadata()?;
        #[cfg(windows)]
        if std::os::windows::fs::MetadataExt::file_attributes(&meta) & 0x400 != 0 {
            continue; // junctions and other reparse points
        }
        let path = format!("{folder}/{name}");
        if meta.is_dir() {
            children.push(path);
        } else if meta.is_file() {
            files.push((
                path,
                Entry {
                    size: meta.len(),
                    modified: DateTime::<Utc>::from(meta.modified()?).to_rfc3339(),
                    project: project.map(str::to_owned),
                },
            ));
        }
    }
    {
        let mut scan = result.lock().unwrap();
        if let Some(name) = project {
            scan.projects.insert(name.to_owned());
        }
        scan.files.extend(files);
    }
    children.par_iter().try_for_each(|path| visit(root, path, result, gate))
}

// Handover projects can span former names or have no project code. Retain
// those associations for new siblings as well as for unchanged files.
pub fn match_existing(db: &Connection, scan: &mut Scan) -> Result<()> {
    let mut known = BTreeMap::new();
    let mut stmt = db.prepare("SELECT path, folder_name FROM file JOIN project USING(project_id)")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let path = row.get_ref(0)?.as_str()?;
        let name = row.get_ref(1)?.as_str()?;
        let Some((folder, _)) = path.rsplit_once('/') else { continue };
        // Some root-level files belong to the group itself. Never let those
        // two-level keys claim the whole tree of newly discovered projects.
        let depth = if folder.split('/').nth(1).is_some_and(|p| p.eq_ignore_ascii_case("projects")) {
            Some(3)
        } else {
            folder.split('/').position(|p| p == name)
        };
        if let Some((i, _)) = depth.and_then(|i| path.match_indices('/').nth(i)) {
            let prefix = &path[..=i];
            if !known.contains_key(prefix) {
                known.insert(prefix.to_owned(), name.to_owned());
            }
        } else if let Some(entry) = scan.files.get_mut(path) {
            entry.project = Some(name.to_owned());
            scan.projects.insert(name.to_owned());
        }
    }
    for (start, name) in known {
        for (path, entry) in scan.files.range_mut(start.clone()..) {
            if !path.starts_with(&start) {
                break;
            }
            if entry.project.as_ref() == Some(&name) {
                continue;
            }
            if let Some(old) = entry.project.replace(name.clone()) {
                scan.projects.remove(&old);
            }
        }
    }
    for name in scan.files.values().filter_map(|e| e.project.as_ref()) {
        if !scan.projects.contains(name) {
            scan.projects.insert(name.clone());
        }
    }
    Ok(())
}

pub fn projects(db: &Connection, scan: &Scan) -> Result<usize> {
    let mut insert = db.prepare(
        "INSERT INTO project(project_id,folder_name,name,start_month)
        VALUES(?1,?2,?3,?4) ON CONFLICT(folder_name) DO NOTHING",
    )?;
    let mut alias = db.prepare(
        "INSERT OR IGNORE INTO project_alias(alias,alias_written,project_id,source)
        VALUES(?1,?2,?3,?4)",
    )?;
    let mut count = 0;
    for folder in &scan.projects {
        let id = stable_id(&format!("project/{folder}"));
        let code = CODE.captures(folder);
        let month = code.as_ref().map(|m| format!("20{}-{}", &m[1], &m[2]));
        let short = code.map_or(folder.as_str(), |m| folder[m[0].len()..].trim());
        let name = if short.is_empty() { folder } else { short };
        if insert.execute(params![id, folder, name, month])? == 0 {
            continue;
        }
        count += 1;
        for (written, source) in [(folder.as_str(), "folder"), (name, "name")] {
            let key = normalize_alias(written);
            if !key.is_empty() {
                alias.execute(params![key, written, id, source])?;
            }
        }
    }
    Ok(count)
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::layout::DATABASE_SQL;
    use std::fs;

    #[test]
    fn project_keys() -> Result<()> {
        let folders = [PathBuf::from(r"\\example\a\Projects"), PathBuf::from(r"\\example\b")];
        assert_eq!(root(&folders)?, Path::new(r"\\example"));
        #[cfg(windows)]
        assert_eq!(prefixes(&folders, &root(&folders)?)?, ["a/Projects/", "b/"]);
        assert_eq!(project("a/Projects/2009_project/Hall/2610-photos"), Some("Hall"));
        assert_eq!(project("a/Projects/2610-Hall/old"), Some("2610-Hall"));
        assert_eq!(project("a/ordinary"), None);
        Ok(())
    }

    #[test]
    fn list_files_and_preserve_existing_names() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let share = dir.path().join("archive");
        let folder = share.join("260101-Red Hall");
        for skip in [".AppleDouble", "__MACOSX", "._sidecar"] {
            fs::create_dir_all(folder.join(skip))?;
            fs::write(folder.join(skip).join("ignore.txt"), "skip")?;
        }
        fs::write(folder.join("._fork"), "skip")?;
        fs::write(folder.join("plans.txt"), "123")?;
        fs::write(share.join("root.txt"), "hello")?;
        let gate = Mutex::new(false);
        let result = scan(std::slice::from_ref(&share), &gate)?;
        assert_eq!(result.files.len(), 2);
        let key = "archive/260101-Red Hall/plans.txt";
        assert_eq!(result.root.join(key), folder.join("plans.txt"));
        assert_eq!(result.files[key].size, 3);
        assert!(DateTime::parse_from_rfc3339(&result.files[key].modified).is_ok());
        assert!(result.files["archive/root.txt"].project.is_none());
        let db = Connection::open_in_memory()?;
        db.execute_batch(DATABASE_SQL)?;
        assert_eq!(projects(&db, &result)?, 1);
        assert_eq!(projects(&db, &result)?, 0);
        let id = stable_id("project/260101-Red Hall");
        let month: String = db.query_row(
            "SELECT start_month FROM project JOIN project_alias USING(project_id)
             WHERE project_id=? AND alias='redhall' AND period IS NULL AND use IS NULL
               AND size IS NULL AND client_kind IS NULL",
            [id],
            |r| r.get(0),
        )?;
        assert_eq!(month, "2026-01");
        db.execute("INSERT INTO project(project_id,folder_name,name) VALUES(2,'Projects','Projects')", [])?;
        db.execute("INSERT INTO file(file_id,project_id,path,folder,name,extension,size_bytes,modified_at,state)
                    VALUES(1,?,'archive/Projects/group/Old/a.txt','archive/Projects/group/Old','a.txt','txt',0,'2026-01-01','read'),
                          (2,2,'archive/Projects/b.txt','archive/Projects','b.txt','txt',0,'2026-01-01','read')", [id])?;
        fs::create_dir_all(share.join("Projects/group/Old"))?;
        fs::write(share.join("Projects/group/Old/b.txt"), "more")?;
        fs::create_dir_all(share.join("Projects/group/New"))?;
        fs::write(share.join("Projects/group/New/a.txt"), "new")?;
        let mut result = scan(std::slice::from_ref(&share), &gate)?;
        match_existing(&db, &mut result)?;
        assert_eq!(result.files["archive/Projects/group/Old/b.txt"].project.as_deref(), Some("260101-Red Hall"));
        assert_eq!(result.files["archive/Projects/group/New/a.txt"].project.as_deref(), Some("New"));
        assert!(scan(&[dir.path().join("missing")], &gate).is_err());
        assert!(scan(&[share], &Mutex::new(true)).is_err());
        Ok(())
    }
}
