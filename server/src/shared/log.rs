//! The log of questions: every question with its answer, how it was rated, and what became of a bad one.

use std::cell::Cell;
use std::collections::HashMap;
use std::rc::Rc;
use std::time::Duration;

use chrono::DateTime;
use regex::Regex;
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::Mutex;
use tokio::time::timeout;

use super::daily::{Daily, Locate, PC, now, rows};
use super::fault::{BAD_INPUT, Fault, NO_SERVER, NOT_FOUND, fault};
use super::work::{Shared, aside, begin};
use super::{contracts, files};

/// How many threads read the files of a folder at a time.
const READERS: usize = 8;

/// An id that is the only one in the office: the PC, the time and a number.
pub fn question_id() -> String {
    thread_local!(static LAST: Cell<u64> = const { Cell::new(0) });
    LAST.set(LAST.get() + 1);
    let plain = |unit: u16| match u8::try_from(unit) {
        Ok(byte @ (b'a'..=b'z' | b'0'..=b'9' | b'-')) => byte as char,
        _ => '-',
    };
    let pc: String = PC.to_lowercase().encode_utf16().map(plain).collect();
    format!("{pc}-{}-{}", chrono::Utc::now().timestamp_millis(), LAST.get())
}

/// All lines of a folder, in the order of the files.
async fn load(folder: String) -> Result<Vec<Value>, Fault> {
    let paths = aside(move || {
        let named = Regex::new(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}_.+\.jsonl$").expect("a pattern");
        let mut paths = Vec::new();
        for entry in std::fs::read_dir(files::exact(&folder))? {
            let name = entry?.file_name().to_string_lossy().into_owned();
            if named.is_match(&name) {
                paths.push(files::join(&folder, &name));
            }
        }
        Ok::<_, Fault>(paths)
    })
    .await?;
    let read = |paths: &[String]| {
        let paths = paths.to_vec();
        aside(move || {
            let read = paths.iter().map(|path| rows(path, contracts::question_log()));
            read.collect::<Result<Vec<_>, _>>()
        })
    };
    let groups = paths.chunks(paths.len().div_ceil(READERS).max(1)).map(read);
    let read = futures_util::future::try_join_all(groups).await?;
    Ok(read.into_iter().flatten().flatten().collect())
}

/// The questions of these lines with what came after them, the latest first.
fn entries(mut records: Vec<Value>) -> Vec<Value> {
    records.sort_by_cached_key(|row| {
        let at = DateTime::parse_from_rfc3339(row["at"].as_str().unwrap_or_default());
        at.ok().map(|at| at.timestamp_millis())
    });
    let mut entries: Vec<Value> = Vec::new();
    let mut places: HashMap<String, usize> = HashMap::new();
    let id = |row: &Value| row["question_id"].as_str().unwrap_or_default().to_owned();
    for row in records.iter().filter(|row| row["kind"] == "question") {
        let place = *places.entry(id(row)).or_insert(entries.len());
        // A later answer to the same question takes the place of the one found by words alone.
        let asked_at = entries.get(place).map_or(&row["at"], |before| &before["asked_at"]).clone();
        let mut entry = Map::new();
        for key in [
            "question_id",
            "conversation_id",
            "question",
            "database_version",
            "status",
            "sentences",
            "sources",
            "person",
            "standalone",
        ] {
            if let Some(value) = row.get(key) {
                entry.insert(key.into(), value.clone());
            }
        }
        entry.insert("asked_at".into(), asked_at);
        entry.insert("rating".into(), Value::Null);
        entry.insert("resolution".into(), Value::Null);
        if place == entries.len() {
            entries.push(entry.into());
        } else {
            entries[place] = entry.into();
        }
    }
    for row in &records {
        let Some(entry) = places.get(&id(row)).map(|&place| &mut entries[place]) else { continue };
        if row["kind"] == "rating" && row["person"] == entry["person"] && entry["rating"].is_null() {
            entry["rating"] = row["rating"].clone();
        }
        if row["kind"] == "resolution" {
            entry["resolution"] = json!({ "doc_id": row["doc_id"], "resolved_at": row["at"] });
        }
    }
    entries.reverse();
    entries
}

pub struct Log {
    local: String,
    daily: Rc<Daily>,
    locate: Locate,
    turn: Mutex<()>,
}

impl Log {
    /// This PC's own lines are kept apart for each publication folder.
    pub fn new(home: &str, folder: &str, locate: Locate) -> Rc<Self> {
        let digest: String = Sha256::digest(folder).iter().map(|byte| format!("{byte:02x}")).collect();
        let local = files::join(home, &format!("log/{digest}"));
        let daily = Daily::new(local.clone(), "questions", contracts::question_log(), locate.clone());
        Rc::new(Log { local, daily, locate, turn: Mutex::default() })
    }

    /// What this PC knows and what the office's folder tells in time.
    pub async fn list(&self) -> Vec<Value> {
        let own = load(self.local.clone()).await.unwrap_or_default();
        let source = (self.locate)().await;
        if source.is_empty() {
            return entries(own);
        }
        let shared = timeout(Duration::from_millis(1500), load(files::join(&source, "questions"))).await;
        let shared = shared.unwrap_or(Ok(vec![])).unwrap_or_default();
        entries([shared, own].concat())
    }

    /// The whole log, or an error: the keeper must not take a part for all.
    pub async fn list_all(&self) -> Result<Vec<Value>, Fault> {
        let own = load(self.local.clone()).await.unwrap_or_default();
        let source = (self.locate)().await;
        if source.is_empty() {
            return Ok(entries(own));
        }
        let shared = match load(files::join(&source, "questions")).await {
            Ok(shared) => shared,
            // A folder in reach can have no questions yet.
            Err(error) if error.is("ENOENT") && aside(move || files::exact(&source).exists()).await => vec![],
            Err(_) => return Err(fault(NO_SERVER)),
        };
        Ok(entries([shared, own].concat()))
    }

    /// When the event was written.
    async fn write(&self, person: &str, mut event: Value) -> Result<String, Fault> {
        let at = now();
        event["person"] = person.into();
        event["pc"] = PC.as_str().into();
        event["at"] = at.as_str().into();
        if !contracts::question_log().fits(&event) {
            return Err(fault(BAD_INPUT));
        }
        // A network stall must not keep a completed answer from the screen.
        let _ = timeout(Duration::from_millis(250), self.daily.append(&event)?).await;
        Ok(at)
    }

    pub async fn append(&self, person: &str, event: Value) -> Result<String, Fault> {
        let _turn = self.turn.lock().await;
        self.write(person, event).await
    }

    pub async fn rate(&self, person: &str, question_id: &str, rating: &str) -> Result<Value, Fault> {
        let _turn = self.turn.lock().await;
        let mut entries = self.list().await.into_iter();
        let mut entry = entries.find(|entry| entry["question_id"] == question_id).ok_or_else(|| fault(NOT_FOUND))?;
        if entry["person"] != person {
            return Err(fault(("not_the_asker", "질문한 사람만 평가할 수 있습니다.")));
        }
        if !entry["rating"].is_null() {
            return Err(fault(("already_rated", "이미 평가한 답입니다.")));
        }
        self.write(person, json!({ "kind": "rating", "question_id": question_id, "rating": rating })).await?;
        entry["rating"] = rating.into();
        Ok(entry)
    }

    /// Sends what this PC still holds.
    pub fn sync(self: &Rc<Self>) -> Shared<()> {
        let log = self.clone();
        begin(async move {
            let _turn = log.turn.lock().await;
            log.daily.sync().await
        })
    }
}
