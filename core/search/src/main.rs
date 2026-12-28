//! The program that holds the data: one JSON request a line, `contracts/core.schema.json`. A request
//! runs on one version of the data from start to end.
mod session;
mod turn;
mod versions;

use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use parts::Trouble;
use search::archive;
use search::settings::Settings;
use serde_json::{Value, json};
use session::Session;
use versions::Versions;

fn emit(message: Value) {
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{message}");
    let _ = out.flush();
}

fn finish(id: &str, op: &str, result: Result<Value>) {
    match result {
        Ok(v) => emit(json!({"id":id,"op":op,"result":v})),
        Err(e) => {
            let (code, message) = match (e.downcast_ref(), e.to_string().as_str()) {
                (Some(Trouble::NoServer), _) => ("no_server", "사무실 네트워크에 연결해 주세요.".into()),
                (Some(Trouble::Unpublished), _) => ("no_database", "사무실 서버에 아직 자료가 없습니다.".into()),
                (Some(Trouble::NoSpace { missing }), _) => {
                    // rounded up, so that this much is enough
                    let gigabytes = missing.div_ceil(100_000_000) as f64 / 10.0;
                    ("no_space", format!("자료를 받으려면 이 PC에 빈 공간이 {gigabytes:.1}GB 더 필요합니다."))
                }
                (Some(Trouble::Damaged), _) => ("core_failed", "받은 파일이 원본과 달라서 자료를 바꾸지 않았습니다.".into()),
                (_, "bad_input") => ("bad_input", "입력한 내용을 확인해 주세요.".into()),
                (_, "no_database") => ("no_database", "자료를 먼저 받아 주세요.".into()),
                (_, "not_found") => ("not_found", "요청한 항목이나 자료 버전을 찾을 수 없습니다.".into()),
                (_, "stopped") => ("stopped", "답 쓰기를 멈췄습니다.".into()),
                (_, "request_running") => ("request_running", "이미 답을 쓰고 있습니다.".into()),
                _ => ("core_failed", "자료를 처리할 수 없습니다.".to_string()),
            };
            emit(json!({"id":id,"error":{"code":code,"message":message}}));
        }
    }
}

fn valid(op: &str, v: &Value) -> bool {
    let Some(obj) = v.as_object() else { return false };
    let keys = |names: &[&str]| obj.keys().all(|k| names.contains(&k.as_str()));
    let text = |k: &str| v[k].as_str().is_some_and(|s| !s.is_empty());
    let id = |k: &str| v[k].as_u64().is_some_and(|n| (1..=9007199254740991).contains(&n));
    match op {
        "open_database" => keys(&["home"]) && text("home"),
        "load_model" => keys(&["model", "model_file"]) && text("model") && text("model_file"),
        "copy_database" => keys(&["folder"]) && text("folder"),
        "count_files" => obj.is_empty(),
        "stop" => keys(&["target_id"]) && text("target_id"),
        "search_documents" => {
            keys(&["question", "extra_terms"])
                && text("question")
                && v.get("extra_terms").is_none_or(|x| {
                    x.as_array()
                        .is_some_and(|a| a.iter().all(|t| t.as_str().is_some_and(|s| !s.is_empty())))
                })
        }
        "get_document" => {
            keys(&["doc_id", "database_version", "start_byte", "end_byte"])
                && id("doc_id")
                && (!obj.contains_key("database_version") || text("database_version"))
                && ["start_byte", "end_byte"].iter().all(|k| v.get(k).is_none_or(Value::is_u64))
        }
        "check_quote" => keys(&["doc_id", "quote"]) && id("doc_id") && text("quote"),
        "list_projects" => obj.is_empty() || keys(&["text"]) && text("text"),
        "get_project" => keys(&["project_id"]) && id("project_id"),
        "list_project_files" => {
            keys(&["project_id", "folder_name", "cursor", "limit"])
                && id("project_id") != v["folder_name"].is_string()
                && (!obj.contains_key("cursor") || text("cursor"))
                && v.get("limit").is_none_or(|l| l.as_u64().is_some_and(|n| (1..=200).contains(&n)))
        }
        "get_file" => obj.len() == 1 && (text("path") || id("file_id")),
        "prepare_answer" => keys(&["conversation_id"]) && v.get("conversation_id").is_none_or(Value::is_string),
        "create_answer" => {
            keys(&["request", "question_id", "history"])
                && text("question_id")
                && v["question_id"]
                    .as_str()
                    .unwrap()
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
                && valid("turn_request", &v["request"])
                && v.get("history").is_none_or(|h| {
                    h.as_array()
                        .is_some_and(|a| a.iter().all(|e| e["question"].is_string() && e["sentences"].is_array()))
                })
        }
        "turn_request" => {
            keys(&["request_id", "question", "conversation_id", "widen"])
                && text("request_id")
                && text("question")
                && ["conversation_id", "widen"].iter().all(|k| v.get(k).is_none_or(Value::is_string))
        }
        _ => false,
    }
}

/// The questions under way, by the id of their request, and what tells each to stop.
type Pending = Mutex<HashMap<String, Arc<AtomicBool>>>;

fn stop(pending: &Pending, target: &str) -> Result<Value> {
    let mut pending = pending.lock().unwrap();
    pending.remove(target).context("not_found")?.store(true, Ordering::Release);
    finish(target, "create_answer", Err(anyhow::anyhow!("stopped")));
    Ok(json!({}))
}

/// Everything but an answer and a stop.
fn run(versions: &Versions, op: &str, input: &Value, say: impl Fn(Value)) -> Result<Value> {
    let path = |key: &str| Path::new(input[key].as_str().unwrap_or_default());
    let build = || Ok::<_, anyhow::Error>(PathBuf::from(std::env::var_os("KNOWTHINGS_BUILD").context("missing build")?));
    match op {
        "open_database" => versions.open(path("home"), &build()?.join("kiwi"), say),
        "load_model" => {
            let model = input["model"].as_str().context("bad_input")?;
            versions.load_model(model, path("model_file"), &build()?.join("model").join("tokenizer.json"))?;
            Ok(json!({}))
        }
        "copy_database" => {
            let received = versions.copy(path("folder"), say)?;
            Ok(json!({"database": versions.state(), "received_bytes": received}))
        }
        "search_documents" => {
            let end = Instant::now() + Duration::from_secs_f64(Settings::default().model_wait_seconds);
            versions.wait_for_model(Some(end), &AtomicBool::new(false), |_| {})?;
            let terms: Vec<String> = input.get("extra_terms").cloned().map(serde_json::from_value).transpose()?.unwrap_or_default();
            let (found, mut out) = turn::search(&*versions.active()?, input["question"].as_str().context("bad_input")?, &terms)?;
            if found.words_only {
                out["words_only"] = true.into();
            }
            Ok(out)
        }
        _ => {
            let database = versions.active()?;
            match input["database_version"].as_str() {
                Some(version) if version != database.store.version() => archive::query(&versions.earlier(version)?, op, input),
                _ => archive::query(&database.store, op, input),
            }
        }
    }
}

fn main() {
    let versions = &Versions::default();
    let pending = &Pending::default();
    let session = &Mutex::new(Session::default());
    std::thread::scope(|scope| {
        let (open, closed) = mpsc::channel::<()>();
        scope.spawn(move || {
            while closed.recv_timeout(Duration::from_secs(60)) == Err(mpsc::RecvTimeoutError::Timeout) {
                // the programs end after the lock is given back, so that no question meets it
                let ended = session.try_lock().map(|mut s| s.idle());
                drop(ended);
            }
        });
        for line in io::stdin().lock().lines().map_while(Result::ok) {
            let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
            let Some(id) = msg["id"].as_str().filter(|s| !s.is_empty()).map(String::from) else {
                continue;
            };
            let op = msg["op"].as_str().unwrap_or("").to_owned();
            let input = msg["input"].clone();
            if op == "turn_request" || !valid(&op, &input) || msg.as_object().unwrap().len() != 3 {
                finish(&id, &op, Err(anyhow::anyhow!("bad_input")));
                continue;
            }
            if op == "stop" {
                finish(&id, &op, stop(pending, input["target_id"].as_str().unwrap()));
                continue;
            }
            if op == "prepare_answer" {
                // while an answer is written, its program runs. Here in the loop, so that no question comes in between
                if let Ok(mut session) = session.try_lock() {
                    session.prepare(input["conversation_id"].as_str());
                }
                finish(&id, &op, Ok(json!({})));
                continue;
            }
            if op != "create_answer" {
                scope.spawn(move || {
                    let say = |progress| emit(json!({"id":id,"op":op,"progress":progress}));
                    finish(&id, &op, run(versions, &op, &input, say))
                });
                continue;
            }
            let stopped = Arc::new(AtomicBool::new(false));
            pending.lock().unwrap().insert(id.clone(), stopped.clone());
            scope.spawn(move || {
                let result = turn::answer(versions, session, &stopped, &input, |progress| {
                    let tasks = pending.lock().unwrap();
                    if tasks.contains_key(&id) && !stopped.load(Ordering::Acquire) {
                        emit(json!({"id":id,"op":op,"progress":progress}));
                    }
                });
                let mut tasks = pending.lock().unwrap();
                if !stopped.load(Ordering::Acquire) {
                    tasks.remove(&id);
                    finish(&id, &op, result);
                }
            });
        }
        drop(open);
        versions.close();
        for stopped in pending.lock().unwrap().values() {
            stopped.store(true, Ordering::Release);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_keeper_operations_and_bad_inputs() {
        assert!(!valid("configure", &json!({})));
        assert!(!valid("get_document", &json!({"doc_id":0})));
        assert!(!valid("list_project_files", &json!({"project_id":1,"limit":201})));
        assert!(!valid("get_file", &json!({"file_id":1,"path":"a"})));
        assert!(valid("search_documents", &json!({"question":"별","extra_terms":["하늘"]})));
        assert!(valid("prepare_answer", &json!({})) && !valid("prepare_answer", &json!({"conversation_id":1})));
        assert!(stop(&Pending::default(), "finished").is_err());
    }
}
