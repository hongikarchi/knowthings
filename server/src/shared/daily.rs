//! One file of JSON lines per PC and local day. This PC's own files stay in a local folder and are sent on to a
//! subfolder of the publication folder. On reconnect only the lines that are missing there are sent, also when the
//! program ended between the two.

use std::cell::RefCell;
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::ptr::null_mut;
use std::rc::Rc;
use std::sync::LazyLock;

use chrono::{DateTime, Local, Utc};
use futures_util::future::LocalBoxFuture;
use serde_json::Value;
use tokio::sync::Mutex;
use windows_sys::Win32::System::SystemInformation::{ComputerNameDnsHostname, GetComputerNameExW};

use super::fault::{Fault, NO_SERVER, fault};
use super::schema::Schema;
use super::work::{Shared, aside, begin};
use super::{contracts, files, json};

/// Finds the publication folder that is in reach; empty when none is.
pub type Locate = Rc<dyn Fn() -> LocalBoxFuture<'static, String>>;

/// The name of this PC.
pub static PC: LazyLock<String> = LazyLock::new(|| {
    let mut length = 0;
    // SAFETY: the first call asks only for the length, the second gets a buffer of that length.
    unsafe {
        GetComputerNameExW(ComputerNameDnsHostname, null_mut(), &mut length);
        let mut name = vec![0; length as usize];
        GetComputerNameExW(ComputerNameDnsHostname, name.as_mut_ptr(), &mut length);
        String::from_utf16_lossy(&name[..length as usize])
    }
});

pub fn now() -> String {
    Utc::now().format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

/// The day on which something happened, by the clock on the wall.
pub fn day(at: &str) -> String {
    match DateTime::parse_from_rfc3339(at) {
        Ok(at) => at.with_timezone(&Local).format("%Y-%m-%d").to_string(),
        Err(_) => at.chars().take(10).collect(),
    }
}

/// The lines of a file that fit. A line that does not hides no other: someone who writes at this moment can leave half a
/// line at the end.
pub fn rows(path: &str, valid: Schema) -> Result<Vec<Value>, Fault> {
    let bytes = match fs::read(files::exact(path)) {
        Ok(bytes) => bytes,
        Err(error) => {
            let fault = Fault::from(error);
            return if fault.is("ENOENT") { Ok(vec![]) } else { Err(fault) };
        }
    };
    let text = String::from_utf8_lossy(&bytes);
    Ok(text.split('\n').filter_map(json::parse).filter(|row| valid.fits(row)).collect())
}

/// Adds lines to the end of a file.
fn add(path: &str, lines: &str) -> Result<(), Fault> {
    Ok(OpenOptions::new().append(true).create(true).open(files::exact(path))?.write_all(lines.as_bytes())?)
}

pub struct Daily {
    local: String,
    name: &'static str,
    valid: Schema<'static>,
    locate: Locate,
    /// Files with lines that may not have been sent yet, the longest waiting first.
    waiting: RefCell<Vec<String>>,
    turn: Mutex<()>,
}

impl Daily {
    pub fn new(local: String, name: &'static str, valid: Schema<'static>, locate: Locate) -> Rc<Self> {
        let daily = Daily { local, name, valid, locate, waiting: RefCell::default(), turn: Mutex::default() };
        // Without a folder there is no history yet.
        daily.waiting.replace(daily.files().unwrap_or_default());
        Rc::new(daily)
    }

    pub fn files(&self) -> Result<Vec<String>, Fault> {
        let end = format!("_{}.jsonl", *PC);
        let mut files = Vec::new();
        for entry in fs::read_dir(files::exact(&self.local))? {
            files.push(entry?.file_name().to_string_lossy().into_owned());
        }
        files.retain(|file| file.ends_with(&end));
        files.sort();
        Ok(files)
    }

    /// Sends what waits, one delivery after the other.
    pub fn sync(self: &Rc<Self>) -> Shared<()> {
        let daily = self.clone();
        begin(async move {
            let _turn = daily.turn.lock().await;
            daily.deliver().await;
            Ok(())
        })
    }

    async fn deliver(&self) {
        if self.waiting.borrow().is_empty() {
            return;
        }
        let source = (self.locate)().await;
        if source.is_empty() {
            return;
        }
        while !self.waiting.borrow().is_empty() {
            let file = self.waiting.borrow_mut().remove(0);
            let (local, remote) = (files::join(&self.local, &file), files::join(&source, self.name));
            let (source, name, valid) = (source.clone(), file.clone(), self.valid);
            if aside(move || replay(&source, &local, &remote, &name, valid)).await.is_err() {
                self.wait(file);
                break;
            }
        }
    }

    fn wait(&self, file: String) {
        let mut waiting = self.waiting.borrow_mut();
        if !waiting.contains(&file) {
            waiting.push(file);
        }
    }

    /// The line is on this PC when the call returns. What it returns ends when the line has been sent.
    pub fn append(self: &Rc<Self>, row: &Value) -> Result<Shared<()>, Fault> {
        let file = format!("{}_{}.jsonl", day(row["at"].as_str().unwrap_or_default()), *PC);
        fs::create_dir_all(files::exact(&self.local))?;
        add(&files::join(&self.local, &file), &(json::text(row) + "\n"))?;
        self.wait(file);
        Ok(self.sync())
    }

    pub fn path(&self, file: &str) -> String {
        files::join(&self.local, file)
    }
}

/// Sends the lines of one file that are not there yet.
fn replay(source: &str, local: &str, remote: &str, name: &str, valid: Schema) -> Result<(), Fault> {
    if !files::exact(&files::join(source, contracts::parts_pointer())).exists() {
        return Err(fault(NO_SERVER));
    }
    fs::create_dir_all(files::exact(remote))?;
    let remote = files::join(remote, name);
    let lines = |path| Ok::<_, Fault>(rows(path, valid)?.iter().map(json::text).collect::<Vec<_>>());
    let known: HashSet<_> = lines(&remote)?.into_iter().collect();
    let missing: Vec<_> = lines(local)?.into_iter().filter(|line| !known.contains(line)).collect();
    if missing.is_empty() { Ok(()) } else { add(&remote, &(missing.join("\n") + "\n")) }
}

#[cfg(test)]
mod tests {
    use futures_util::FutureExt;
    use serde_json::json;

    use super::*;
    use crate::shared::trial::folder;
    use crate::shared::work::run;

    #[test]
    fn a_day_is_the_one_on_the_wall() {
        let midnight = Local::now().date_naive().and_hms_opt(0, 0, 0).unwrap().and_local_timezone(Local).unwrap();
        let before = midnight - chrono::Duration::milliseconds(1);
        for time in [midnight, before] {
            let at = time.with_timezone(&Utc).format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string();
            assert_eq!(day(&at), time.format("%Y-%m-%d").to_string());
        }
    }

    #[test]
    fn a_line_that_does_not_fit_hides_no_other_and_only_missing_lines_are_sent() {
        run(async {
            let (_home, home) = folder();
            let (local, office) = (files::join(&home, "local"), files::join(&home, "office"));
            let copy = |bytes: u32, seconds: &str| {
                let event =
                    format!(r#"{{"kind":"copy","first":true,"what":"documents","bytes":{bytes},"seconds":{seconds}}}"#);
                format!(r#"{{"at":"2026-01-01T03:00:00.000Z","pc":"a","version":"0.11.0","event":{event}}}"#)
            };
            // As JavaScript wrote them. A mark at the start and half a line at the end belong to lines that do not fit.
            let (small, whole, last) = (copy(1, "1e-7"), copy(2, "3"), copy(4, "0.25"));
            let held = format!("\u{feff}{}\n{small}\n{{\"at\":1}}\n\n{whole}\nno line\n{}", copy(3, "1"), &last[..40]);
            let file = format!("2026-01-01_{}.jsonl", *PC);
            fs::create_dir_all(&local).unwrap();
            fs::write(files::join(&local, &file), held).unwrap();

            let place = office.clone();
            let locate: Locate = Rc::new(move || {
                let place = place.clone();
                async { place }.boxed_local()
            });
            let daily = Daily::new(local.clone(), "sent", contracts::schema("diagnostics.schema.json#"), locate);
            // The office is not in reach yet.
            daily.sync().await.unwrap();
            fs::create_dir_all(files::join(&office, "sent")).unwrap();
            fs::write(files::join(&office, contracts::parts_pointer()), "{}").unwrap();
            let sent = files::join(&office, &format!("sent/{file}"));
            fs::write(&sent, format!("{small}\n")).unwrap();
            daily.sync().await.unwrap();
            daily.sync().await.unwrap();
            assert_eq!(fs::read_to_string(&sent).unwrap(), format!("{small}\n{whole}\n"));

            let row = json::parse(&last).unwrap();
            daily.append(&row).unwrap().await.unwrap();
            let own = format!("{}_{}.jsonl", day("2026-01-01T03:00:00.000Z"), *PC);
            assert!(fs::read_to_string(files::join(&local, &own)).unwrap().ends_with(&format!("{last}\n")));
            assert!(rows(&files::join(&local, "none"), daily.valid).unwrap().is_empty());
            assert_eq!(json!(daily.files().unwrap()), json!([own]));
        });
    }
}
