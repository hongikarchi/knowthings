//! Where a program lies and where it keeps its own files.

use std::env;
use std::fs;

use super::files;

/// The folder that the program lies in.
fn own() -> String {
    files::join(&env::current_exe().expect("a program knows where it lies").to_string_lossy(), "..")
}

/// The repository, for a program that Cargo built and that still lies there.
fn repository() -> Option<String> {
    let target = files::join(&own(), "..");
    let server = files::join(&target, "..");
    let built = files::name(&target) == "target" && files::name(&server) == "server";
    built.then(|| files::join(&server, ".."))
}

/// The folder that holds the core's programs and the pages.
pub fn root() -> String {
    repository().unwrap_or_else(own)
}

/// Takes what `server/.env` of the repository says, a line `NAME=value` for each. What the environment has already wins.
///
/// # Safety
/// No other thread runs yet.
pub unsafe fn read_environment() {
    let Some(root) = repository() else { return };
    let text = fs::read_to_string(files::exact(&files::join(&root, "server/.env"))).unwrap_or_default();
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
