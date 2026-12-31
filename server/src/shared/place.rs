//! Where a program lies and where it keeps its own files.

use std::env;
use std::fs;

use super::files;

/// The folder that holds the core's programs and the pages: the program's own, or the repository's for one that Cargo built.
pub fn root() -> String {
    let program = env::current_exe().expect("a program knows where it lies");
    let folder = files::join(&program.to_string_lossy(), "..");
    let above = files::join(&folder, "../..");
    if above.to_lowercase().ends_with("\\server") && files::name(&files::join(&folder, "..")) == "target" {
        return files::join(&above, "..");
    }
    folder
}

/// Takes what `server/.env` of a repository says, a line `NAME=value` for each. What the environment has already wins.
///
/// # Safety
/// No other thread runs yet.
pub unsafe fn read_environment(root: &str) {
    let text = fs::read_to_string(files::exact(&files::join(root, "server/.env"))).unwrap_or_default();
    for (name, value) in text.lines().filter_map(|line| line.split_once('=')) {
        let (name, value) = (name.trim(), value.trim());
        let plain = ['"', '\''].iter().find_map(|&quote| value.strip_prefix(quote)?.strip_suffix(quote));
        if !name.is_empty() && !name.starts_with('#') && env::var_os(name).is_none() {
            // SAFETY: the caller's promise.
            unsafe { env::set_var(name, plain.unwrap_or(value)) };
        }
    }
}

/// The folder of the settings and of what was received.
pub fn home(program: &str) -> String {
    let own = || {
        files::join(&env::var("LOCALAPPDATA").or_else(|_| env::var("USERPROFILE")).unwrap_or_default(), "knowthings")
    };
    env::var("KNOWTHINGS_HOME").map_or_else(|_| files::join(&own(), program), |home| files::resolve(&home))
}
