//! Reader child. A request pins its database before the next line is read.
mod catalog;
mod session;
mod turn;

use anyhow::{Context, Result, ensure};
use search::{
    reader::{Language, Reader, SearchResult},
    settings::Settings,
    store::WorkingDatabase,
};
use serde_json::{Value, json};
use session::{Limit, Session};
use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::time::{Duration, Instant};

struct Database {
    path: PathBuf,
    version: String,
    reader: Mutex<Reader<WorkingDatabase>>,
}

impl Database {
    fn open(input: &Value) -> Result<(Self, Value)> {
        let path = PathBuf::from(input["database_file"].as_str().context("bad_input")?);
        let version = path.file_name().and_then(|x| x.to_str()).context("bad_input")?.to_owned();
        let build = PathBuf::from(std::env::var_os("KNOWTHINGS_BUILD").context("missing build")?);
        let store = WorkingDatabase::open(&path)?;
        let built: String = store.catalogue().query_row("SELECT value FROM meta WHERE key='built_at'", [], |r| r.get(0))?;
        let model = Path::new(input["model_file"].as_str().context("bad_input")?);
        let language = Language::load(&build.join("kiwi"))?;
        language.load_model(model, &build.join("model/tokenizer.json"))?;
        let reader = Reader::open(Box::new(store), Arc::new(language), Settings::default())?;
        let state = json!({"database_version":version,"built_at":built,"read_up_to":reader.read_up_to,"copying":null,"progress":null});
        Ok((
            Self {
                path,
                version,
                reader: Mutex::new(reader),
            },
            state,
        ))
    }
    /// The same version once more, for a request beside a running search.
    fn store(&self) -> Result<WorkingDatabase> {
        WorkingDatabase::open(&self.path)
    }
    fn search(&self, question: &str, terms: &[String]) -> Result<(SearchResult, Value)> {
        let reader = self.reader.lock().unwrap();
        let store = self.store()?;
        let year = "SELECT CAST(strftime('%Y','now','localtime') AS INTEGER)";
        let year = store.catalogue().query_row(year, [], |r| r.get(0))?;
        let result = reader.search_wider(question, terms, year)?;
        let out = catalog::ranked(&store, &self.version, &result, &reader.read_up_to)?;
        Ok((result, out))
    }
}

#[derive(Default)]
struct Versions {
    active: Option<Arc<Database>>,
    previous: Option<(String, PathBuf)>,
}

impl Versions {
    fn switch(&mut self, new: Database) {
        if let Some(old) = self.active.replace(Arc::new(new))
            && old.version != self.active.as_ref().unwrap().version
        {
            self.previous = Some((old.version.clone(), old.path.clone()));
        }
    }
}

fn emit(message: Value) {
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{message}");
    let _ = out.flush();
}

fn finish(id: &str, op: &str, result: Result<Value>) {
    match result {
        Ok(v) => emit(json!({"id":id,"op":op,"result":v})),
        Err(e) => {
            let (code, message) = match e.to_string().as_str() {
                "bad_input" => ("bad_input", "입력한 내용을 확인해 주세요."),
                "no_database" => ("no_database", "자료를 먼저 받아 주세요."),
                "not_found" => ("not_found", "요청한 항목이나 자료 버전을 찾을 수 없습니다."),
                "stopped" => ("stopped", "답 쓰기를 멈췄습니다."),
                "request_running" => ("request_running", "이미 답을 쓰고 있습니다."),
                _ => ("core_failed", "자료를 처리할 수 없습니다."),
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
        "open_database" => keys(&["database_file", "model_file"]) && text("database_file") && text("model_file"),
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
            keys(&["project_id", "cursor", "limit"])
                && id("project_id")
                && (!obj.contains_key("cursor") || text("cursor"))
                && v.get("limit").is_none_or(|l| l.as_u64().is_some_and(|n| (1..=200).contains(&n)))
        }
        "get_file" => obj.len() == 1 && (text("path") || id("file_id")),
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

type Pending = Mutex<HashMap<String, Arc<Limit>>>;

fn stop(pending: &Pending, target: &str) -> Result<Value> {
    let mut pending = pending.lock().unwrap();
    let limit = pending.remove(target).context("not_found")?;
    limit.cancelled.store(true, Ordering::Release);
    finish(target, "create_answer", Err(anyhow::anyhow!("stopped")));
    Ok(json!({}))
}

fn main() {
    let versions = &Mutex::new(Versions::default());
    let pending = &Pending::default();
    let session = &Mutex::new(Session::default());
    let timeout = Duration::from_secs_f64(Settings::default().answer_timeout_seconds);
    std::thread::scope(|scope| {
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
            if op == "open_database" {
                scope.spawn(move || {
                    let result = Database::open(&input).map(|(db, state)| {
                        versions.lock().unwrap().switch(db);
                        state
                    });
                    finish(&id, &op, result)
                });
                continue;
            }
            let (active, previous) = {
                let v = versions.lock().unwrap();
                (v.active.clone(), v.previous.clone())
            };
            let Some(db) = active else {
                finish(&id, &op, Err(anyhow::anyhow!("no_database")));
                continue;
            };
            if op == "create_answer" {
                let limit = Arc::new(Limit {
                    until: Instant::now() + timeout,
                    cancelled: AtomicBool::new(false),
                });
                pending.lock().unwrap().insert(id.clone(), limit.clone());
                scope.spawn(move || {
                    let Ok(mut ai) = session.try_lock() else {
                        if pending.lock().unwrap().remove(&id).is_some() {
                            finish(&id, &op, Err(anyhow::anyhow!("request_running")))
                        }
                        return;
                    };
                    let result = turn::answer(&db, &mut ai, &limit, &input, |progress| {
                        let tasks = pending.lock().unwrap();
                        if tasks.contains_key(&id) && !limit.cancelled.load(Ordering::Acquire) {
                            emit(json!({"id":id,"op":op,"progress":progress}));
                        }
                    });
                    let mut tasks = pending.lock().unwrap();
                    if limit.cancelled.load(Ordering::Acquire) || result.is_err() || limit.check().is_err() {
                        *ai = Session::default();
                    }
                    if !limit.cancelled.load(Ordering::Acquire) {
                        tasks.remove(&id);
                        finish(&id, &op, result);
                    }
                });
                continue;
            }
            scope.spawn(move || {
                let read = || -> Result<Value> {
                    if op == "search_documents" {
                        let terms = input
                            .get("extra_terms")
                            .cloned()
                            .map(serde_json::from_value::<Vec<String>>)
                            .transpose()?
                            .unwrap_or_default();
                        return Ok(db.search(input["question"].as_str().unwrap(), &terms)?.1);
                    }
                    if let Some(version) = input["database_version"].as_str()
                        && version != db.version
                    {
                        let (name, path) = previous.context("not_found")?;
                        ensure!(version == name && path.is_file(), "not_found");
                        return catalog::query(&WorkingDatabase::open(&path)?, version, &op, &input);
                    }
                    catalog::query(&db.store()?, &db.version, &op, &input)
                };
                finish(&id, &op, read())
            });
        }
        for limit in pending.lock().unwrap().values() {
            limit.cancelled.store(true, Ordering::Release);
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
        assert!(stop(&Pending::default(), "finished").is_err());
    }
}
