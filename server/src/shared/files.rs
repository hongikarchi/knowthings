//! Paths as they have been written from the start, since the core gets them as text, and where they lie for the system.

use std::os::windows::ffi::OsStrExt;
use std::path::PathBuf;
use std::ptr::null_mut;
use std::{env, io};

use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

const SEPARATORS: [char; 2] = ['\\', '/'];

/// The whole path, without `.` and `..`, whatever is there.
pub fn resolve(path: &str) -> String {
    let (own, own_whole, rest) = split(path);
    let here = env::current_dir().unwrap_or_default();
    let here = here.to_string_lossy();
    let (device, _, before) = split(&here);
    let device = if own.is_empty() { device } else { own };
    let before = if own_whole { "" } else { before };
    let mut parts: Vec<&str> = Vec::new();
    for part in before.split(SEPARATORS).chain(rest.split(SEPARATORS)) {
        match part {
            "" | "." => {}
            ".." => drop(parts.pop()),
            part => parts.push(part),
        }
    }
    format!("{device}\\{}", parts.join("\\"))
}

pub fn join(folder: &str, name: &str) -> String {
    resolve(&format!("{folder}\\{name}"))
}

pub fn is_absolute(path: &str) -> bool {
    split(path).1
}

/// The last name of a path.
pub fn name(path: &str) -> &str {
    path.trim_end_matches(SEPARATORS).rsplit(SEPARATORS).next().unwrap_or_default()
}

/// The path for the system, which then takes every name letter for letter: long ones, `CON`, or one that ends in a point.
pub fn exact(path: &str) -> PathBuf {
    let path = resolve(path);
    match path.strip_prefix(r"\\") {
        Some(share) if share.starts_with(['?', '.']) => path.into(),
        Some(share) => format!(r"\\?\UNC\{share}").into(),
        None => format!(r"\\?\{path}").into(),
    }
}

/// How many bytes this user can still write where a folder lies.
pub fn free_space(folder: &str) -> io::Result<u64> {
    let path: Vec<u16> = exact(&join(folder, ".")).as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0;
    // SAFETY: the path ends in a zero, and the number is written to during the call only.
    match unsafe { GetDiskFreeSpaceExW(path.as_ptr(), &mut free, null_mut(), null_mut()) } {
        0 => Err(io::Error::last_os_error()),
        _ => Ok(free),
    }
}

/// The drive or the share a path names, whether the path is whole, and what follows.
fn split(path: &str) -> (String, bool, &str) {
    let named = |path: &str| path.find(SEPARATORS).unwrap_or(path.len());
    let is_separator = |at: usize| matches!(path.as_bytes().get(at), Some(b'\\' | b'/'));
    if is_separator(0) {
        if is_separator(1) {
            let server = &path[2..2 + named(&path[2..])];
            if matches!(server, "." | "?") && path.len() > 3 {
                return (format!(r"\\{server}"), true, &path[3..]);
            }
            let behind = path[2 + server.len()..].trim_start_matches(SEPARATORS);
            let share = &behind[..named(behind)];
            if !server.is_empty() && !share.is_empty() {
                return (format!(r"\\{server}\{share}"), true, &behind[share.len()..]);
            }
        }
        return (String::new(), true, &path[1..]);
    }
    let bytes = path.as_bytes();
    if bytes.first().is_some_and(u8::is_ascii_alphabetic) && bytes.get(1) == Some(&b':') {
        return (path[..2].into(), is_separator(2), &path[2..]);
    }
    (String::new(), false, path)
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    #[test]
    fn a_path_is_tidied_and_taken_letter_for_letter() {
        for (path, whole, exactly) in [
            (r"C:\a/b/..\c", r"C:\a\c", r"\\?\C:\a\c"),
            (r"C:\a\", r"C:\a", r"\\?\C:\a"),
            (r"C:\..\b. ", r"C:\b. ", r"\\?\C:\b. "),
            (r"C:\a\CON", r"C:\a\CON", r"\\?\C:\a\CON"),
            (r"C:\a:stream", r"C:\a:stream", r"\\?\C:\a:stream"),
            ("//server/share/a/../../b", r"\\server\share\b", r"\\?\UNC\server\share\b"),
            (r"\\?\C:\b", r"\\?\C:\b", r"\\?\C:\b"),
            // one name written with whole letters and with their parts stays two names
            ("C:\\\u{ac00}", "C:\\\u{ac00}", "\\\\?\\C:\\\u{ac00}"),
            ("C:\\\u{1100}\u{1161}", "C:\\\u{1100}\u{1161}", "\\\\?\\C:\\\u{1100}\u{1161}"),
        ] {
            assert_eq!(resolve(path), whole);
            assert_eq!(exact(path), Path::new(exactly));
        }
        assert_eq!(resolve("a"), format!("{}\\a", env::current_dir().unwrap().display()));
        assert_eq!(join(r"C:\a\", "b"), r"C:\a\b");
        for (path, whole) in
            [("C:a", false), ("C:/a", true), (r"\a", true), (r"\\s\t", true), ("a", false), ("", false)]
        {
            assert_eq!(is_absolute(path), whole, "{path}");
        }
        assert_eq!(name(r"C:\a\b.onnx"), "b.onnx");
    }

    #[test]
    fn free_space_is_told_only_of_a_folder_that_is_there() {
        let folder = tempfile::tempdir().unwrap();
        let folder = folder.path().to_str().unwrap();
        assert!(free_space(folder).unwrap() > 0);
        assert!(free_space(&join(folder, "none")).is_err());
    }

    #[test]
    fn a_file_with_a_long_or_unusual_name_is_written_and_read() {
        let folder = tempfile::tempdir().unwrap();
        let folder = folder.path().to_str().unwrap();
        for name in ["CON", "point.", "blank ", &"long".repeat(60)] {
            let path = join(&join(folder, &"deep".repeat(50)), name);
            std::fs::create_dir_all(exact(&path).parent().unwrap()).unwrap();
            std::fs::write(exact(&path), name).unwrap();
            assert_eq!(std::fs::read_to_string(exact(&path)).unwrap(), name);
        }
        std::fs::remove_dir_all(exact(&join(folder, &"deep".repeat(50)))).unwrap();
    }
}
