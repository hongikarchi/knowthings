//! Each worker keeps its JSON-lines command open. Back pressure bounds unindexed text.
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::{Mutex, mpsc::sync_channel};

use anyhow::{Result, ensure};
use common::layout::stable_id;
use serde::Deserialize;
use serde_json::json;

// An explicit stop must reach the parsers' children too, even while a
// worker is blocked reading a response. The parsers own all time limits.
#[cfg(windows)]
mod processes {
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use std::process::Child;
    use windows_sys::Win32::System::JobObjects::{AssignProcessToJobObject, CreateJobObjectW, TerminateJobObject};

    pub fn new() -> std::io::Result<OwnedHandle> {
        // SAFETY: default attributes, unnamed job. Only the returned owner closes it.
        let handle = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if handle.is_null() {
            return Err(std::io::Error::last_os_error());
        }
        Ok(unsafe { OwnedHandle::from_raw_handle(handle) })
    }

    pub fn add(job: &OwnedHandle, child: &Child) -> std::io::Result<()> {
        // SAFETY: both handles remain borrowed for the duration of the call.
        if unsafe { AssignProcessToJobObject(job.as_raw_handle(), child.as_raw_handle()) } == 0 {
            return Err(std::io::Error::last_os_error());
        }
        Ok(())
    }

    pub fn stop(job: &OwnedHandle) {
        // SAFETY: this unnamed job contains only this run's extractor trees.
        unsafe {
            TerminateJobObject(job.as_raw_handle(), 1);
        }
    }
}

#[derive(Deserialize)]
pub struct Output {
    id: i64,
    state: String,
    pub reason: Option<String>,
    pub date: Option<String>,
    pub documents: Vec<Document>,
    #[serde(skip)]
    pub partial: bool,
}

#[derive(Deserialize)]
pub struct Document {
    pub name: Option<String>,
    pub kind: String,
    pub text: String,
    pub pages: Option<i64>,
    flags: Vec<String>,
}

struct Worker {
    child: Child,
    lines: BufReader<ChildStdout>,
}

impl Worker {
    fn start(command: &mut Command) -> Result<Self> {
        let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
        let lines = BufReader::new(child.stdout.take().unwrap());
        Ok(Self { child, lines })
    }

    fn read(&mut self, path: &Path, id: i64) -> Result<Output> {
        let stdin = self.child.stdin.as_mut().unwrap();
        writeln!(stdin, "{}", json!({"path":path,"id":id}))?;
        stdin.flush()?;
        let mut line = String::new();
        self.lines.read_line(&mut line)?;
        let mut out: Output = serde_json::from_str(&line)?;
        ensure!(
            out.id == id
                && match out.state.as_str() {
                    "read" => out.reason.is_none() && !out.documents.is_empty(),
                    "not_read" => out.reason.is_some() && out.documents.is_empty(),
                    _ => false,
                },
            "invalid extractor result"
        );
        let count = out.documents.len();
        out.documents.retain(|d| !d.flags.iter().any(|s| s == "broken_korean") && !d.text.trim().is_empty());
        out.partial = !out.documents.is_empty()
            && (count != out.documents.len() || out.documents.iter().any(|d| d.flags.iter().any(|s| s == "partial")));
        if out.reason.is_none() && out.documents.is_empty() {
            out.reason = Some("error".into());
        }
        Ok(out)
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        self.child.stdin.take();
        let _ = self.child.wait();
    }
}

pub fn run(
    scan: &crate::walk::Scan,
    paths: Vec<String>,
    script: &Path,
    gate: &Mutex<bool>,
    mut accept: impl FnMut(String, Output) -> Result<()>,
) -> Result<()> {
    let (drawings, others): (Vec<_>, Vec<_>) =
        paths.into_iter().partition(|p| Path::new(p).extension().is_some_and(|e| e.eq_ignore_ascii_case("dwg")));
    let groups = [(true, Mutex::new(drawings.into_iter())), (false, Mutex::new(others.into_iter()))];
    #[cfg(windows)]
    let job = processes::new()?;
    std::thread::scope(|scope| {
        let (send, recv) = sync_channel(8);
        #[cfg(windows)]
        let job = &job;
        for (drawing, jobs) in &groups {
            for _ in 0..4 {
                let send = send.clone();
                scope.spawn(move || {
                    let mut worker = None;
                    while !*gate.lock().unwrap() {
                        let Some(path) = jobs.lock().unwrap().next() else { break };
                        let result = (|| {
                            if worker.is_none() {
                                let mut command = if *drawing {
                                    Command::new(
                                        std::env::var_os("EXTRACT_DWG")
                                            .map(PathBuf::from)
                                            .unwrap_or_else(|| "ExtractDwg.exe".into()),
                                    )
                                } else {
                                    let mut node = Command::new("node");
                                    node.arg(script);
                                    node
                                };
                                worker = Some(Worker::start(&mut command)?);
                                #[cfg(windows)]
                                processes::add(job, &worker.as_ref().unwrap().child)?;
                            }
                            ensure!(!*gate.lock().unwrap(), "stopped");
                            let output = worker.as_mut().unwrap().read(&scan.original(&path), stable_id(&path))?;
                            Ok::<_, anyhow::Error>((path, output))
                        })();
                        let failed = result.is_err();
                        if send.send(result).is_err() || failed {
                            break;
                        }
                    }
                });
            }
        }
        drop(send);
        loop {
            use std::sync::mpsc::RecvTimeoutError;
            let result = match recv.recv_timeout(std::time::Duration::from_millis(200)) {
                _ if *gate.lock().unwrap() => Err(anyhow::anyhow!("stopped")),
                Ok(item) => item.and_then(|(path, out)| accept(path, out)),
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => return Ok(()),
            };
            if result.is_err() {
                #[cfg(windows)]
                processes::stop(job);
                return result;
            }
        }
    })
}
