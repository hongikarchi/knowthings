//! What helps to find a fault from afar: starts, copies, how long questions took, and errors. Never a text, a document's
//! name or a path.

use std::cell::RefCell;
use std::ffi::c_void;
use std::mem::size_of;
use std::ptr::null_mut;
use std::rc::Rc;
use std::time::{Duration, Instant};
use std::{env, fs, panic::Location};

use futures_util::FutureExt;
use serde_json::{Map, Value, json};
use windows_sys::Wdk::System::SystemServices::RtlGetVersion;
use windows_sys::Win32::System::Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW};
use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX, OSVERSIONINFOW};
use windows_sys::w;

use super::connection::programs;
use crate::shared::daily::{Daily, Locate, PC, now, rows};
use crate::shared::fault::Fault;
use crate::shared::http::Handler;
use crate::shared::open::powershell;
use crate::shared::work::{Shared, aside};
use crate::shared::{contracts, files, json};

/// Codes that are told besides those of the contracts. Any other is `unknown`.
const KNOWN: [&str; 8] = ["ai_late", "ai_failed", "ENOENT", "EACCES", "EPERM", "ENOSPC", "EBUSY", "EIO"];

pub struct Diagnostics {
    local: String,
    daily: Rc<Daily>,
}

/// The line that raised an error, by its file's name alone.
fn place(at: &Location) -> String {
    format!("{}:{}:{}", files::name(at.file()), at.line(), at.column())
}

fn code(code: Option<&str>) -> &str {
    let contract = &contracts::error().rule["properties"]["code"]["enum"];
    let known = |code: &&str| {
        KNOWN.contains(code) || contract.as_array().is_some_and(|codes| codes.iter().any(|one| one == code))
    };
    code.filter(known).unwrap_or("unknown")
}

impl Diagnostics {
    pub fn new(home: &str, locate: Locate) -> Rc<Self> {
        let local = files::join(home, "diagnostics");
        let daily = Daily::new(local.clone(), "diagnostics", contracts::schema("diagnostics.schema.json#"), locate);
        Rc::new(Diagnostics { local, daily })
    }

    pub fn sync(&self) -> Shared<()> {
        self.daily.sync()
    }

    fn write(&self, event: Value) {
        let version = env::var("KNOWTHINGS_VERSION").unwrap_or_else(|_| "dev".into());
        let row = json!({ "at": now(), "pc": *PC, "version": version, "event": event });
        if contracts::schema("diagnostics.schema.json#").fits(&row) {
            // A full disk must not make an otherwise usable reader fail.
            let _ = self.daily.append(&row);
        }
    }

    pub fn error(&self, fault: &Fault) {
        self.failed(fault, None);
    }

    fn failed(&self, fault: &Fault, question_id: Option<&str>) {
        let mut event = json!({ "kind": "error", "code": code(fault.code.as_deref()), "stack": [place(fault.at)] });
        if let Some(id) = question_id {
            event["question_id"] = id.into();
        }
        self.write(event);
    }

    /// Follows a question. `partial` says whether the data is still read from the file server.
    pub fn question(self: &Rc<Self>, question_id: &str, partial: Rc<dyn Fn() -> bool>) -> Timing {
        Timing { report: self.clone(), question_id: question_id.into(), partial, round: RefCell::new(Round::new()) }
    }

    /// Tells what goes wrong in the operations that do not tell it themselves.
    pub fn monitor(self: &Rc<Self>, handle: Handler) -> Handler {
        let report = self.clone();
        Rc::new(move |op, input, progress| {
            let (report, reply) = (report.clone(), handle(op, input, progress));
            async move {
                let reply = reply.await;
                if let Err(fault) = &reply
                    && !matches!(op, "create_answer" | "copy_database")
                {
                    report.error(fault);
                }
                reply
            }
            .boxed_local()
        })
    }

    pub fn copy(&self, first: bool, what: &str, bytes: u64, took: Duration) {
        self.write(
            json!({ "kind": "copy", "first": first, "what": what, "bytes": bytes, "seconds": took.as_secs_f64() }),
        );
    }

    pub async fn start(&self) {
        let begun = fs::create_dir_all(files::exact(&self.local)).and_then(|()| files::free_space(&self.local));
        let free = match begun {
            Ok(free) => free,
            Err(error) => return self.error(&error.into()),
        };
        let (windows, cpu, memory) = (windows(), processor(), memory());
        self.write(
            json!({ "kind": "start", "windows": windows, "cpu": cpu, "memory_bytes": memory, "free_bytes": free }),
        );
        let (gpu, (claude, codex)) = tokio::join!(graphics(), programs());
        self.write(json!({ "kind": "programs", "gpu": gpu, "claude": claude, "codex": codex }));
    }

    /// All lines of this PC.
    pub async fn export(&self) -> Result<String, Fault> {
        let paths: Vec<_> = self.daily.files()?.iter().map(|file| self.daily.path(file)).collect();
        aside(move || {
            let valid = contracts::schema("diagnostics.schema.json#");
            let rows = paths.iter().map(|path| rows(path, valid)).collect::<Result<Vec<_>, _>>()?;
            Ok(rows.iter().flatten().map(json::text).collect::<Vec<_>>().join("\n") + "\n")
        })
        .await
    }
}

/// How long a question spends on each step.
pub struct Timing {
    report: Rc<Diagnostics>,
    question_id: String,
    partial: Rc<dyn Fn() -> bool>,
    round: RefCell<Round>,
}

/// From the start, or from the first answer, to the next answer.
struct Round {
    seconds: Map<String, Value>,
    current: &'static str,
    since: Instant,
    attempted: Value,
    from_server: bool,
}

impl Round {
    fn new() -> Self {
        Round {
            seconds: Map::new(),
            current: "prepare",
            since: Instant::now(),
            attempted: Value::Null,
            from_server: false,
        }
    }
}

impl Timing {
    pub fn step(&self, next: &str) {
        let mut round = self.round.borrow_mut();
        let now = Instant::now();
        let before = round.seconds.get(round.current).and_then(Value::as_f64).unwrap_or_default();
        let spent = before + (now - round.since).as_secs_f64();
        let current = round.current;
        round.seconds.insert(current.into(), spent.into());
        round.since = now;
        if next == "search" && (self.partial)() {
            round.from_server = true;
        }
        let steps = ["wait", "understand", "search", "write", "check", "log"];
        if let Some(step) = steps.into_iter().find(|step| *step == next) {
            round.current = step;
        }
    }

    pub fn attempt(&self, program: &Value) {
        if program == "claude" || program == "codex" {
            self.round.borrow_mut().attempted = program.clone();
        }
    }

    /// Tells how it ended. What comes after is counted anew.
    pub fn finish(&self, answered: Result<&Value, &Fault>, words_only: bool) {
        self.step("");
        let round = self.round.replace(Round::new());
        let status = answered.map_or_else(|fault| fault.code.as_deref(), |answer| answer["status"].as_str());
        let outcome = match status {
            Some("ai_late") => "timeout",
            Some("ai_failed") => "error",
            _ if answered.is_err() => "error",
            _ => "answer",
        };
        let program = answered.ok().map(|answer| &answer["ai_program"]).filter(|program| !program.is_null());
        let mut event = json!({
            "kind": "question", "question_id": self.question_id, "seconds": round.seconds,
            "ai_program": program.unwrap_or(&round.attempted), "outcome": outcome,
        });
        if round.from_server {
            event["from_server"] = true.into();
        }
        if words_only {
            event["words_only"] = true.into();
        }
        self.report.write(event);
        if outcome != "answer" {
            let unanswered = Fault { code: status.map(str::to_owned), ..Fault::unknown("") };
            self.report.failed(answered.err().unwrap_or(&unanswered), Some(&self.question_id));
        }
    }
}

/// The version of Windows, such as `10.0.26100`.
fn windows() -> String {
    let mut version = OSVERSIONINFOW { dwOSVersionInfoSize: size_of::<OSVERSIONINFOW>() as u32, ..Default::default() };
    // SAFETY: the structure says its own size.
    unsafe { RtlGetVersion(&mut version) };
    format!("{}.{}.{}", version.dwMajorVersion, version.dwMinorVersion, version.dwBuildNumber)
}

fn processor() -> String {
    let mut name = [0u16; 256];
    let mut bytes = size_of_val(&name) as u32;
    let key = w!("HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0");
    let value = w!("ProcessorNameString");
    let to = (&raw mut name).cast::<c_void>();
    // SAFETY: the buffer is as long as it is said to be.
    let failed = unsafe { RegGetValueW(HKEY_LOCAL_MACHINE, key, value, RRF_RT_REG_SZ, null_mut(), to, &mut bytes) };
    let name = name.split(|&unit| unit == 0).next().filter(|_| failed == 0);
    String::from_utf16_lossy(name.unwrap_or_default())
}

fn memory() -> u64 {
    let mut memory = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    // SAFETY: the structure says its own size.
    unsafe { GlobalMemoryStatusEx(&mut memory) };
    memory.ullTotalPhys
}

async fn graphics() -> Vec<String> {
    let script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-CimInstance Win32_VideoController).Name";
    let names = powershell(script, None, Duration::from_secs(10)).await.unwrap_or_default();
    names.lines().filter(|name| !name.is_empty()).map(str::to_owned).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shared::trial::folder;
    use crate::shared::work::run;

    #[test]
    fn a_day_of_diagnostics_outlives_the_program_tells_no_content_and_is_sent_once() {
        run(async {
            let (_home, home) = folder();
            let share = files::join(&home, "share");
            let start = || {
                let share = share.clone();
                let locate: Locate = Rc::new(move || {
                    let share = share.clone();
                    async { share }.boxed_local()
                });
                Diagnostics::new(&home, locate)
            };
            let report = start();
            report.copy(true, "documents", 123, Duration::from_secs(2));
            report.copy(false, "search", 456, Duration::from_millis(3500));
            let turn = report.question("example-1", Rc::new(|| false));
            ["search", "write", "check", "private"].into_iter().for_each(|step| turn.step(step));
            let answer =
                json!({ "status": "answered", "ai_program": "codex", "question": "private", "sentences": ["private"] });
            turn.finish(Ok(&answer), false);
            let late = report.question("example-2", Rc::new(|| true));
            late.attempt(&"claude".into());
            late.step("search");
            late.finish(Ok(&json!({ "status": "ai_late", "ai_program": null })), true);
            report
                .question("example-3", Rc::new(|| false))
                .finish(Ok(&json!({ "status": "ai_failed", "ai_program": null })), false);
            report.error(&Fault { code: Some("private".into()), ..Fault::unknown(r"private at C:\private.ts:1:2") });
            report.sync().await.unwrap();
            let data = report.export().await.unwrap();
            assert!(!data.contains("private"));
            let rows: Vec<Value> = data.trim().split('\n').map(|line| json::parse(line).unwrap()).collect();
            let valid = contracts::schema("diagnostics.schema.json#");
            assert!(rows.iter().all(|row| valid.fits(row)));
            let mut wrong = rows[0].clone();
            wrong["event"]["text"] = "private".into();
            assert!(!valid.fits(&wrong));
            let events: Vec<&Value> = rows.iter().map(|row| &row["event"]).collect();
            assert_eq!(
                (&events[0]["first"], &events[1]["first"], &events[1]["seconds"]),
                (&true.into(), &false.into(), &3.5.into())
            );
            let steps: Vec<_> = events[2]["seconds"].as_object().unwrap().keys().collect();
            assert_eq!(steps, ["prepare", "search", "write", "check"]);
            assert_eq!(events[2]["ai_program"], "codex");
            assert!(events[2].get("from_server").is_none() && events[2].get("words_only").is_none());
            assert_eq!(
                (&events[3]["ai_program"], &events[3]["from_server"], &events[3]["words_only"]),
                (&"claude".into(), &true.into(), &true.into())
            );
            let outcomes: Vec<_> =
                events.iter().filter(|event| event["kind"] == "question").map(|event| &event["outcome"]).collect();
            assert_eq!(outcomes, ["answer", "timeout", "error"]);
            let last = events.last().unwrap();
            assert_eq!((&last["code"], last["stack"].as_array().unwrap().len()), (&"unknown".into(), 1));

            fs::create_dir(&share).unwrap();
            fs::write(files::join(&share, contracts::parts_pointer()), "{}").unwrap();
            let restarted = start();
            restarted.sync().await.unwrap();
            restarted.sync().await.unwrap();
            let sent: Vec<_> =
                fs::read_dir(files::join(&share, "diagnostics")).unwrap().map(|file| file.unwrap().path()).collect();
            assert_eq!(sent.len(), 1);
            assert_eq!(sent[0].file_name().unwrap().to_str().unwrap(), restarted.daily.files().unwrap()[0]);
            assert_eq!(fs::read_to_string(&sent[0]).unwrap(), data);
        });
    }

    #[test]
    fn the_start_tells_what_the_pc_is() {
        run(async {
            let (_home, home) = folder();
            let report = Diagnostics::new(&home, Rc::new(|| async { String::new() }.boxed_local()));
            report.start().await;
            let lines = report.export().await.unwrap();
            let events: Vec<Value> =
                lines.trim().split('\n').map(|line| json::parse(line).unwrap()["event"].take()).collect();
            assert_eq!(
                (&events[0]["kind"], &events[1]["kind"], events.len()),
                (&"start".into(), &"programs".into(), 2)
            );
            assert!(events[0]["windows"].as_str().unwrap().starts_with("10.0."));
            assert!(
                !events[0]["cpu"].as_str().unwrap().is_empty() && events[0]["memory_bytes"].as_u64().unwrap() > 1 << 30
            );
        });
    }
}
