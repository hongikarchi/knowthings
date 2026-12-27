//! Long-lived keeper child. Only the update worker owns the writable database.
mod update;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use anyhow::{Context, Result, ensure};
use ingest::queries::Queries;
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize, Clone)]
#[serde(deny_unknown_fields)]
struct Settings {
    archive_folders: Vec<PathBuf>,
    publish_folder: PathBuf,
    #[serde(rename = "spreadsheet")]
    _spreadsheet: String,
}

impl Settings {
    fn published(&self) -> Result<Option<PathBuf>> {
        if self.publish_folder.as_os_str().is_empty() {
            return Ok(None);
        }
        let current = self.publish_folder.join(common::layout::POINTER);
        if !current.try_exists()? {
            return Ok(None);
        }
        let pointer: Value = serde_json::from_slice(&std::fs::read(current)?)?;
        let name = ingest::publish::published_name(&pointer["database"])?;
        Ok(Some(self.publish_folder.join(name)))
    }
}

fn send(v: Value) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{v}").and_then(|_| out.flush());
}

fn error(code: &str) -> Value {
    let message = match code {
        "bad_input" => "요청 내용을 확인해 주세요.",
        "update_running" => "이미 갱신하고 있습니다.",
        "no_database" => "아직 게시한 자료가 없습니다.",
        "not_found" => "요청한 항목을 찾을 수 없습니다.",
        _ => {
            return json!({"code":"core_failed","message":"작업을 마치지 못했습니다. 폴더와 실행 환경을 확인해 주세요."});
        }
    };
    json!({"code":code,"message":message})
}

struct Job {
    id: String,
    live: bool,
    gate: Arc<Mutex<bool>>,
    snapshot: Arc<Mutex<Value>>,
    handle: std::thread::JoinHandle<Option<update::Preview>>,
}

#[derive(Default)]
struct Keeper {
    settings: Option<Settings>,
    queries: Queries,
    job: Option<Job>,
    preview: Option<update::Preview>,
}

impl Keeper {
    fn handle(&mut self, build: &Path, id: &str, msg: &Value) -> Result<()> {
        let op = msg["op"].as_str().context("bad_input")?;
        let input = &msg["input"];
        ensure!(msg.as_object().is_some_and(|m| m.len() == 3) && input.is_object(), "bad_input");
        if self.job.as_ref().is_some_and(|j| j.handle.is_finished() || *j.gate.lock().unwrap()) {
            self.preview = self.job.take().unwrap().handle.join().ok().flatten();
        }
        let result = match op {
            "configure" => {
                let settings: Settings = serde_json::from_value(input.clone()).context("bad_input")?;
                ensure!(settings.archive_folders.iter().all(|p| !p.as_os_str().is_empty()), "bad_input");
                self.settings = Some(settings);
                json!({})
            }
            "stop" => {
                let target = input["target_id"].as_str().filter(|s| !s.is_empty() && *s != id).context("bad_input")?;
                ensure!(input.as_object().unwrap().len() == 1, "bad_input");
                let job = self.job.as_ref().filter(|j| j.live && j.id == target).context("not_found")?;
                let mut closed = job.gate.lock().unwrap();
                ensure!(!*closed, "not_found");
                *closed = true;
                drop(closed);
                let _ = self.job.take().unwrap().handle.join();
                json!({})
            }
            "update_database" => {
                let dry = input.get("dry_run").unwrap_or(&Value::Bool(false)).as_bool().context("bad_input")?;
                ensure!(input.as_object().unwrap().keys().all(|k| k == "dry_run"), "bad_input");
                ensure!(self.job.is_none(), "update_running");
                let settings = self.settings.clone().context("bad_input")?;
                ensure!(
                    !settings.archive_folders.is_empty() && (dry || !settings.publish_folder.as_os_str().is_empty()),
                    "bad_input"
                );
                let gate = Arc::new(Mutex::new(false));
                let snapshot = Arc::new(Mutex::new(Value::Null));
                let (g, s, b, key) = (gate.clone(), snapshot.clone(), build.to_owned(), id.to_owned());
                let preview = self.preview.take();
                let handle = std::thread::spawn(move || update::run(&key, &b, settings, dry, &g, &s, preview));
                self.job = Some(Job { id: id.into(), live: !dry, gate, snapshot, handle });
                return Ok(());
            }
            _ => {
                let snapshot = self.job.as_ref().map(|j| j.snapshot.lock().unwrap().clone()).unwrap_or_default();
                let path = self.settings.as_ref().map(Settings::published).transpose()?.flatten();
                self.queries.query(op, input, path.as_deref(), build, snapshot)?
            }
        };
        send(json!({"id":id,"op":op,"result":result}));
        Ok(())
    }
}

fn main() -> Result<()> {
    let mut args = std::env::args_os().skip(1);
    let first = args.next().context("usage: ingest <build>")?;
    if first == "convert" {
        let paths: Vec<PathBuf> = args.map(PathBuf::from).collect();
        let [working, cache, kiwi, out] = &paths[..] else {
            anyhow::bail!("usage: ingest convert <working.sqlite> <cache.sqlite> <kiwi folder> <new folder>")
        };
        return ingest::convert::convert(working, cache, kiwi, out);
    }
    if first == "fill-vectors" {
        let paths: Vec<PathBuf> = args.map(PathBuf::from).collect();
        let [build, other @ ..] = &paths[..] else { anyhow::bail!("usage: ingest fill-vectors <build folder> [<other working.sqlite>]") };
        ensure!(other.len() < 2, "expected one other database");
        return ingest::fill::fill(build, other.first().map(PathBuf::as_path));
    }
    if first == "pack-current" || first == "prune-packs" {
        let folder = args.next().context("missing publication folder")?;
        ensure!(args.next().is_none(), "expected one publication folder");
        return if first == "pack-current" {
            ingest::publish::pack_current(Path::new(&folder))
        } else {
            ingest::publish::prune_packs(Path::new(&folder))
        };
    }
    let build = PathBuf::from(first);
    let mut keeper = Keeper::default();
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        let Some(id) = msg["id"].as_str().filter(|s| !s.is_empty()) else { continue };
        if let Err(e) = keeper.handle(&build, id, &msg) {
            send(json!({"id":id,"error":error(&e.to_string())}));
        }
    }
    if let Some(job) = keeper.job {
        *job.gate.lock().unwrap() = true;
        let _ = job.handle.join();
    }
    Ok(())
}
