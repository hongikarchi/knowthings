//! The reader as it is installed: a program of the window, with the settings of the office built in.

use std::env;
use std::io::{BufRead, Write, stdin, stdout};
use std::thread;

use tokio::sync::mpsc;

use crate::shared::{json, place};

/// What `scripts/program/pack-reader.mjs` builds in: the version, the publication folder and the address of the model.
const PACKED: Option<&str> = option_env!("KNOWTHINGS_READER");

/// Takes the settings that come with the program, and gives the folder it lies in.
///
/// # Safety
/// No other thread runs yet.
pub unsafe fn configure() -> String {
    let root = place::root();
    let Some(packed) = PACKED else {
        // SAFETY: the caller's promise.
        unsafe { place::read_environment(&root) };
        return root;
    };
    let packed = json::parse(packed).expect("the packed settings are JSON");
    let text = |key: &str| packed[key].as_str().expect("a packed setting").to_owned();
    for (name, value) in [
        ("KNOWTHINGS_BUILD", root.clone()),
        ("KNOWTHINGS_VERSION", text("version")),
        ("KNOWTHINGS_DATABASE_FOLDER", text("folder")),
        ("KNOWTHINGS_MODEL_ADDRESS", text("model")),
    ] {
        // SAFETY: the caller's promise.
        unsafe { env::set_var(name, value) };
    }
    root
}

/// The lines of the window. The first confirms that Windows ends this program with the window, each later one asks
/// whether it can quit, and their end asks it to. Without a window there are none.
pub fn window() -> Option<mpsc::UnboundedReceiver<()>> {
    PACKED?;
    let (sender, lines) = mpsc::unbounded_channel();
    // A thread of its own: a read cannot be given up, and the program ends without waiting for it.
    thread::spawn(move || {
        let (mut stdin, mut line) = (stdin().lock(), Vec::new());
        while stdin.read_until(b'\n', &mut line).is_ok_and(|read| read > 0) && sender.send(()).is_ok() {
            line.clear();
        }
    });
    Some(lines)
}

/// Tells the window something. It may be gone.
pub fn say(line: &str) {
    let _ = writeln!(stdout(), "{line}");
}
