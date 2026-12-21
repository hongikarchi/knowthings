//! Each worker keeps its JSON-lines command open. Back pressure bounds unindexed text.
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Mutex, mpsc::sync_channel};
use std::time::{Duration, Instant};

use anyhow::{Context, Result, ensure};
use common::layout::stable_id;
use serde::Deserialize;
use serde_json::json;

// An explicit stop must reach the parsers' children too, even while a
// worker is blocked reading a response. Each supervisor owns a separate tree.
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
        // SAFETY: this unnamed job contains only this worker's extractor tree.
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

impl Output {
    pub fn failed() -> Self {
        Self { id: 0, state: "not_read".into(), reason: Some("error".into()), date: None, documents: vec![], partial: false }
    }
}

// Keep the kill handle separate from blocking pipe I/O.
struct Process {
    child: Child,
    #[cfg(windows)]
    job: std::os::windows::io::OwnedHandle,
    deadline: Option<Instant>,
}

impl Process {
    fn kill(&mut self) {
        #[cfg(windows)]
        processes::stop(&self.job);
        let _ = self.child.kill();
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        self.kill();
        let _ = self.child.wait();
    }
}

struct Worker {
    stdin: ChildStdin,
    lines: BufReader<ChildStdout>,
}

impl Worker {
    fn start(command: &mut Command, slot: &Mutex<Option<Process>>) -> Result<Self> {
        #[cfg(windows)]
        let job = processes::new()?;
        let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
        let stdin = child.stdin.take().unwrap();
        let lines = BufReader::new(child.stdout.take().unwrap());
        let process = Process {
            child,
            #[cfg(windows)]
            job,
            deadline: None,
        };
        #[cfg(windows)]
        processes::add(&process.job, &process.child)?;
        *slot.lock().unwrap() = Some(process);
        Ok(Self { stdin, lines })
    }

    fn read(&mut self, path: &Path, id: i64) -> Result<Output> {
        let stdin = &mut self.stdin;
        writeln!(stdin, "{}", json!({"path":path,"id":id}))?;
        stdin.flush()?;
        let mut line = String::new();
        ensure!(self.lines.read_line(&mut line)? != 0, "extractor closed stdout");
        let mut out: Output = serde_json::from_str(&line).context("invalid extractor JSON")?;
        ensure!(
            out.id == id
                && match out.state.as_str() {
                    "read" => out.reason.is_none() && !out.documents.is_empty(),
                    "not_read" => matches!(out.reason.as_deref(), Some("error" | "empty" | "too_large" | "model" |
                        "photograph" | "render" | "duplicate" | "no_reader")) && out.documents.is_empty(),
                    _ => false,
                },
            "invalid extractor result"
        );
        let count = out.documents.len();
        out.documents.retain(|d| !d.flags.iter().any(|s| s == "broken_korean") && !d.text.trim().is_empty());
        let mut parts = std::collections::HashSet::new();
        ensure!(out.documents.iter().all(|doc| parts.insert(&doc.name)), "duplicate document part");
        out.partial = !out.documents.is_empty()
            && (count != out.documents.len() || out.documents.iter().any(|d| d.flags.iter().any(|s| s == "partial")));
        if out.reason.is_none() && out.documents.is_empty() {
            out.reason = Some("error".into());
        }
        Ok(out)
    }
}

pub fn run(
    scan: &crate::walk::Scan,
    paths: Vec<String>,
    script: &Path,
    gate: &Mutex<bool>,
    accept: impl FnMut(String, Output) -> Result<()>,
) -> Result<()> {
    let limits: serde_json::Value = serde_json::from_str(include_str!("../../../contracts/extract-limits.json"))?;
    // Allow the parser to return partial results at its own deadline.
    let timeout = Duration::from_millis(limits["totalMs"].as_u64().unwrap() + limits["idleMs"].as_u64().unwrap());
    run_workers(scan, paths, script, gate, timeout, accept)
}

fn run_workers(
    scan: &crate::walk::Scan,
    paths: Vec<String>,
    script: &Path,
    gate: &Mutex<bool>,
    timeout: Duration,
    mut accept: impl FnMut(String, Output) -> Result<()>,
) -> Result<()> {
    let (drawings, others): (Vec<_>, Vec<_>) =
        paths.into_iter().partition(|p| Path::new(p).extension().is_some_and(|e| e.eq_ignore_ascii_case("dwg")));
    let groups = [(true, Mutex::new(drawings.into_iter())), (false, Mutex::new(others.into_iter()))];
    let slots = groups.each_ref().map(|_| std::array::from_fn::<_, 4, _>(|_| Mutex::new(None::<Process>)));
    std::thread::scope(|scope| {
        let (send, recv) = sync_channel(8);
        for ((drawing, jobs), pool) in groups.iter().zip(&slots) {
            for slot in pool {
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
                                    ensure!(script.is_file(), "missing document extractor");
                                    let mut node = Command::new("node");
                                    node.arg(script);
                                    node
                                };
                                worker = Some(Worker::start(&mut command, slot).context("start extractor")?);
                            }
                            let deadline = Instant::now() + timeout;
                            slot.lock().unwrap().as_mut().unwrap().deadline = Some(deadline);
                            ensure!(!*gate.lock().unwrap(), "stopped");
                            let result = worker.as_mut().unwrap().read(&scan.original(&path), stable_id(&path));
                            slot.lock().unwrap().as_mut().unwrap().deadline = None;
                            let output = match result {
                                Ok(out) => out,
                                Err(err) => {
                                    worker = None;
                                    slot.lock().unwrap().take();
                                    ensure!(!*gate.lock().unwrap(), "stopped");
                                    let err = if Instant::now() >= deadline { err.context("extractor timeout") } else { err };
                                    crate::log_failure("extract", &err.context(path.clone()));
                                    Output::failed()
                                }
                            };
                            Ok::<_, anyhow::Error>((path, output))
                        })();
                        let failed = result.is_err();
                        if send.send(result).is_err() || failed {
                            break;
                        }
                    }
                    slot.lock().unwrap().take();
                });
            }
        }
        drop(send);
        loop {
            use std::sync::mpsc::RecvTimeoutError;
            for slot in slots.iter().flatten() {
                if let Some(p) = slot.lock().unwrap().as_mut()
                    && p.deadline.is_some_and(|at| Instant::now() >= at) {
                    p.kill();
                }
            }
            let result = match recv.recv_timeout(std::time::Duration::from_millis(200)) {
                _ if *gate.lock().unwrap() => Err(anyhow::anyhow!("stopped")),
                Ok(item) => item.and_then(|(path, out)| accept(path, out)),
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => return Ok(()),
            };
            if result.is_err() {
                for slot in slots.iter().flatten() {
                    if let Some(p) = slot.lock().unwrap().as_mut() {
                        p.kill();
                    }
                }
                return result;
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_broken_reply_crash_or_hang_only_fails_its_file() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        std::fs::create_dir(&archive)?;
        let script = dir.path().join("test.mjs");
        std::fs::write(&script, r#"
            import {createInterface} from 'node:readline';
            for await (const line of createInterface({input:process.stdin})) {
              const {id,path}=JSON.parse(line);
              if (path.endsWith('crash')) process.exit(1);
              if (path.endsWith('hang')) await new Promise(resolve=>setTimeout(resolve,60000));
              const text=path.endsWith('invalid') ? '\ud800' : 'ok';
              const documents=[{kind:'txt',text,flags:[]}];
              console.log(JSON.stringify({id,state:'read',documents}));
            }
        "#)?;
        let gate = Mutex::new(false);
        let scan = crate::walk::scan(&[archive], &gate)?;
        let paths = ["hang","crash","invalid","hang","ok","good","end","last"]
            .map(|name| format!("archive/{name}")).to_vec();
        let mut done = 0;
        run_workers(&scan, paths, &script, &gate, Duration::from_secs(2), |path, out| {
            let bad = ["hang","crash","invalid"].iter().any(|s| path.ends_with(s));
            assert_eq!(out.reason.as_deref(), bad.then_some("error"));
            done += 1;
            Ok(())
        })?;
        assert_eq!(done, 8);
        Ok(())
    }
}
