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

pub struct Scan {
    pub root: PathBuf,
    pub(crate) sources: Vec<(String, PathBuf)>,
    pub files: BTreeMap<String, Entry>,
    pub projects: BTreeSet<String>,
    pub skipped: Vec<String>,
}

impl Scan {
    pub fn original(&self, key: &str) -> PathBuf {
        self.source(key).1.join(key)
    }

    /// Whether the archive folder that holds this file still answers.
    pub fn answers(&self, key: &str) -> bool {
        let (prefix, server) = self.source(key);
        server.join(prefix).is_dir()
    }

    /// Whether the file still has the size and time of the listing.
    pub fn unchanged(&self, key: &str) -> bool {
        let e = &self.files[key];
        std::fs::metadata(self.original(key))
            .is_ok_and(|m| m.len() == e.size && m.modified().is_ok_and(|at| stamp(at) == e.modified))
    }

    fn source(&self, key: &str) -> &(String, PathBuf) {
        self.sources.iter().find(|(prefix, _)| key.starts_with(prefix)).unwrap()
    }
}

pub struct Entry {
    pub size: u64,
    pub modified: String,
    pub project: Option<String>,
}

fn stamp(at: std::time::SystemTime) -> String {
    DateTime::<Utc>::from(at).to_rfc3339()
}

/// The type of a file by its name: the extension in lower case, empty without one.
pub(crate) fn extension(path: &Path) -> String {
    path.extension().unwrap_or_default().to_string_lossy().to_lowercase()
}

fn slash(path: &Path) -> Result<String> {
    Ok(path.to_str().context("invalid path")?.replace('\\', "/"))
}

#[cfg(windows)]
fn mapping(drive: u8) -> Result<Option<PathBuf>> {
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::{Foundation::ERROR_NOT_CONNECTED, NetworkManagement::WNet::WNetGetConnectionW};
    let name = [drive as u16, b':' as u16, 0];
    let mut target = vec![0u16; 32768];
    let mut size = target.len() as u32;
    // SAFETY: name is terminated, target holds size UTF-16 units for the duration of the call.
    match unsafe { WNetGetConnectionW(name.as_ptr(), target.as_mut_ptr(), &mut size) } {
        ERROR_NOT_CONNECTED => Ok(None),
        0 => {
            let len = target.iter().position(|c| *c == 0).context("invalid drive mapping")?;
            Ok(Some(std::ffi::OsString::from_wide(&target[..len]).into()))
        }
        code => Err(std::io::Error::from_raw_os_error(code as i32).into()),
    }
}

#[cfg(windows)]
fn expand(folder: PathBuf, lookup: impl FnOnce(u8) -> Result<Option<PathBuf>>) -> Result<PathBuf> {
    use std::path::{Component, Prefix};
    let mut parts = folder.components();
    if let Some(Component::Prefix(prefix)) = parts.next()
        && let Prefix::Disk(letter) = prefix.kind()
        && let Some(remote) = lookup(letter)?
    {
        ensure!(parts.next() == Some(Component::RootDir), "relative drive path");
        return Ok(remote.join(parts.as_path()));
    }
    Ok(folder)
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

/// macOS resource forks (ADR-009) and Office lock files are skipped by path (SPEC).
fn is_sidecar(key: &str) -> bool {
    key.split(['\\', '/']).any(|s| {
        s.eq_ignore_ascii_case(".AppleDouble") || s.eq_ignore_ascii_case("__MACOSX") || s.starts_with("._") || s.starts_with("~$")
    })
}

fn sources(folders: &[PathBuf], common: &Path) -> Result<Vec<(String, PathBuf)>> {
    folders
        .iter()
        .map(|folder| {
            let path = slash(folder)?;
            let server = if path.starts_with("//") { root(std::slice::from_ref(folder))? } else { common.to_owned() };
            let base = format!("{}/", slash(&server)?.trim_end_matches('/'));
            let relative = path.strip_prefix(&base).context("different archive roots")?.trim_end_matches('/');
            ensure!(!relative.is_empty() && !is_sidecar(relative), "invalid archive folder");
            Ok((format!("{relative}/"), server))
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
    #[cfg(windows)]
    let folders = folders.into_iter().map(|p| expand(p, mapping)).collect::<Result<Vec<_>>>()?;
    let root = root(&folders)?;
    let paths = sources(&folders, &root)?;
    let result = Mutex::new(Scan {
        root,
        sources: paths.clone(),
        files: BTreeMap::new(),
        projects: BTreeSet::new(),
        skipped: Vec::new(),
    });
    // Bound simultaneous share calls independently of the CPU count.
    rayon::ThreadPoolBuilder::new().num_threads(24).build()?.install(|| {
        paths.par_iter().enumerate().try_for_each(|(i, (prefix, server))| {
            let start = std::time::Instant::now();
            let n = visit(server, prefix.trim_end_matches('/'), &result, gate, true)?;
            eprintln!("folder {} listed {n} in {:.2}s", i + 1, start.elapsed().as_secs_f64());
            Ok::<_, anyhow::Error>(())
        })
    })?;
    Ok(result.into_inner().unwrap())
}

fn visit(root: &Path, folder: &str, result: &Mutex<Scan>, gate: &Mutex<bool>, top: bool) -> Result<usize> {
    ensure!(!*gate.lock().unwrap(), "stopped");
    let project = project(folder);
    let mut children = Vec::new();
    let mut files = Vec::new();
    let entries = match std::fs::read_dir(root.join(folder)) {
        Ok(entries) => entries,
        Err(err)
            if !top
                && (matches!(err.kind(), std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::NotFound)
                    || (cfg!(windows) && matches!(err.raw_os_error(), Some(123 | 206)))) =>
        {
            eprintln!("subfolder unavailable: {:?}", err.raw_os_error());
            result.lock().unwrap().skipped.push(format!("{folder}/"));
            return Ok(0);
        }
        Err(err) => return Err(err.into()),
    };
    for item in entries {
        ensure!(!*gate.lock().unwrap(), "stopped");
        let item = item?;
        let name = item.file_name().into_string().ok().context("invalid filename")?;
        if is_sidecar(&name) || (!folder.contains('/') && name.eq_ignore_ascii_case("#recycle")) {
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
                    modified: stamp(meta.modified()?),
                    project: project.map(str::to_owned),
                },
            ));
        }
    }
    let n = files.len();
    {
        let mut scan = result.lock().unwrap();
        if let Some(name) = project {
            scan.projects.insert(name.to_owned());
        }
        let previous = scan.files.len();
        scan.files.extend(files);
        let total = scan.files.len();
        if previous / 100000 != total / 100000 {
            eprintln!("listing {total} files");
        }
    }
    let nested: usize = children.par_iter().map(|path| visit(root, path, result, gate, false)).sum::<Result<_>>()?;
    Ok(n + nested)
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
    fn the_type_of_a_file_is_its_extension_in_lower_case() {
        for (path, kind) in [
            ("archive/plan.pdf", "pdf"),
            ("archive/PLAN.PDF", "pdf"),
            ("archive/plan.v2.Dwg", "dwg"),
            ("archive/no.type/plan", ""),
            ("archive/.pdf", ""),
            ("archive/plan.", ""),
        ] {
            let e = Entry { size: 7, modified: String::new(), project: None };
            assert_eq!(crate::reuse::key(path, &e), (kind.to_owned(), 7), "{path}");
        }
    }

    #[test]
    fn sidecars_by_path() {
        assert!(is_sidecar(r"share\proj\.AppleDouble\a.pdf"));
        assert!(is_sidecar("share/proj/._a.pdf"));
        assert!(is_sidecar("share/proj/~$a.docx"));
        assert!(!is_sidecar("share/proj/a.pdf"));
        assert!(!is_sidecar("share/proj/a~$.pdf"));
    }

    #[test]
    fn project_keys() -> Result<()> {
        let folders = [PathBuf::from(r"\\example\a\Projects"), PathBuf::from(r"\\example\b")];
        assert_eq!(root(&folders)?, Path::new(r"\\example"));
        let paths = sources(&folders, &root(&folders)?)?;
        assert_eq!(paths[0].0, "a/Projects/");
        assert_eq!(paths[1].0, "b/");
        assert_eq!(project("a/Projects/2009_project/Hall/2610-photos"), Some("Hall"));
        assert_eq!(project("a/Projects/2610-Hall/old"), Some("2610-Hall"));
        assert_eq!(project("a/ordinary"), None);
        Ok(())
    }

    #[test]
    #[cfg(windows)]
    fn share_keys_survive_server_and_drive_changes() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(DATABASE_SQL)?;
        db.execute_batch("
            CREATE TEMP TABLE fingerprint(file_id INTEGER PRIMARY KEY, hash BLOB);
            INSERT INTO file VALUES
              (1,null,'team/Projects/a.txt','team/Projects','a.txt','txt',7,'2026-01-01T00:00:00Z','read',null,null,null),
              (2,null,'team/Projects/b.txt','team/Projects','b.txt','txt',7,'2026-01-01T00:00:00Z','read',null,null,null),
              (3,null,'other/c.txt','other','c.txt','txt',7,'2026-01-01T00:00:00Z','read',null,null,null);
        ")?;
        for address in [r"\\office\team\Projects", r"\\192.0.2.1\team\Projects", r"Z:\Projects", r"Y:\"] {
            let folder = expand(address.into(), |drive| Ok(Some(match drive {
                b'Z' => r"\\office\team".into(),
                b'Y' => r"\\192.0.2.1\team\Projects".into(),
                _ => unreachable!(),
            })))?;
            let folders = std::slice::from_ref(&folder);
            let root = root(folders)?;
            let sources = sources(folders, &root)?;
            let key = format!("{}a.txt", sources[0].0);
            let entry = Entry { size: 7, modified: "2026-01-01T00:00:00Z".into(), project: None };
            let scan = Scan {
                root,
                sources,
                files: BTreeMap::from([(key.clone(), entry)]),
                projects: BTreeSet::new(),
                skipped: Vec::new(),
            };
            assert_eq!(scan.original(&key), folder.join("a.txt"));
            let plan = crate::delta::compare(&db, &scan, true, &Mutex::new(false))?;
            assert_eq!(plan.count(), 1);
            assert!(plan.removed.contains("team/Projects/b.txt"));
        }
        Ok(())
    }

    #[test]
    fn unavailable_subfolder_is_not_a_removal() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let share = dir.path().join("archive");
        fs::create_dir(&share)?;
        let gate = Mutex::new(false);
        let result = Mutex::new(scan(&[share], &gate)?);
        assert_eq!(visit(dir.path(), "archive/hidden", &result, &gate, false)?, 0);
        assert!(visit(dir.path(), "archive/hidden", &result, &gate, true).is_err());
        let db = Connection::open_in_memory()?;
        db.execute_batch(DATABASE_SQL)?;
        db.execute_batch("
            CREATE TEMP TABLE fingerprint(file_id INTEGER PRIMARY KEY, hash BLOB);
            INSERT INTO file VALUES
              (1,null,'archive/hidden/a','archive/hidden','a','',1,'2026-01-01','read',null,null,null),
              (2,null,'archive/hidden2/a','archive/hidden2','a','',1,'2026-01-01','read',null,null,null);
        ")?;
        let plan = crate::delta::compare(&db, &result.into_inner().unwrap(), true, &gate)?;
        assert_eq!(plan.skipped_folders, 1);
        assert_eq!(plan.removed, BTreeSet::from(["archive/hidden2/a".to_owned()]));
        Ok(())
    }

    #[test]
    fn list_files_and_preserve_existing_names() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let share = dir.path().join("archive");
        let folder = share.join("260101-Red Hall");
        fs::create_dir_all(share.join("#recycle"))?;
        fs::write(share.join("#recycle/old.txt"), "old")?;
        for skip in [".AppleDouble", "__MACOSX", "._sidecar"] {
            fs::create_dir_all(folder.join(skip))?;
            fs::write(folder.join(skip).join("ignore.txt"), "skip")?;
        }
        fs::write(folder.join("._fork"), "skip")?;
        fs::write(folder.join("~$plans.docx"), "skip")?;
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
