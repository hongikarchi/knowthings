//! Each worker keeps its JSON-lines command open. Back pressure bounds unindexed text.
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::{Mutex, mpsc::sync_channel};

use anyhow::{Result, ensure};
use common::layout::stable_id;
use serde::Deserialize;
use serde_json::json;

#[derive(Deserialize)]
pub struct Output {
    id: i64,
    state: String,
    pub reason: Option<String>,
    pub date: Option<String>,
    pub documents: Vec<Document>,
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
        out.documents.retain(|d| !d.flags.iter().any(|s| s == "broken_korean") && !d.text.trim().is_empty());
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
    root: &Path,
    paths: Vec<String>,
    script: &Path,
    gate: &Mutex<bool>,
    mut accept: impl FnMut(String, Output) -> Result<()>,
) -> Result<()> {
    let (drawings, others): (Vec<_>, Vec<_>) =
        paths.into_iter().partition(|p| Path::new(p).extension().is_some_and(|e| e.eq_ignore_ascii_case("dwg")));
    let groups = [(true, Mutex::new(drawings.into_iter())), (false, Mutex::new(others.into_iter()))];
    std::thread::scope(|scope| {
        let (send, recv) = sync_channel(8);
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
                            }
                            let output = worker.as_mut().unwrap().read(&root.join(&path), stable_id(&path))?;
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
        for result in recv {
            let (path, out) = result?;
            ensure!(!*gate.lock().unwrap(), "stopped");
            accept(path, out)?;
        }
        Ok(())
    })
}
