//! The bad answers of the office, oldest first, until somebody has decided what each of them should have found.

use std::cell::RefCell;
use std::collections::HashSet;
use std::rc::Rc;

use futures_util::FutureExt;
use serde_json::{Value, json};

use super::archive::Archive;
use crate::shared::fault::{Fault, NOT_FOUND, fault};
use crate::shared::log::Log;
use crate::shared::work::{Finally, Shared};

pub struct Reviews {
    log: Rc<Log>,
    data: Rc<Archive>,
    saving: RefCell<HashSet<String>>,
}

impl Reviews {
    pub fn new(home: &str, folder: &str, data: Rc<Archive>) -> Rc<Self> {
        let source = folder.to_owned();
        let locate = Rc::new(move || futures_util::future::ready(source.clone()).boxed_local());
        Rc::new(Reviews { log: Log::new(home, folder, locate), data, saving: RefCell::default() })
    }

    pub async fn list(&self) -> Result<Vec<Value>, Fault> {
        let mut entries = self.log.list_all().await?;
        entries.retain(|entry| entry["rating"] == "bad" && entry["resolution"].is_null());
        entries.reverse();
        Ok(entries)
    }

    async fn find(&self, question_id: &Value) -> Result<Value, Fault> {
        let mut entries = self.list().await?.into_iter();
        entries.find(|entry| entry["question_id"] == *question_id).ok_or_else(|| fault(NOT_FOUND))
    }

    pub async fn candidates(&self, question_id: &Value) -> Result<Value, Fault> {
        let entry = self.find(question_id).await?;
        self.data.candidates(entry.get("standalone").unwrap_or(&entry["question"])).await
    }

    /// Notes the document that would have answered the question, or that there is none.
    pub async fn resolve(&self, question_id: &Value, doc_id: &Value) -> Result<Value, Fault> {
        let id = question_id.as_str().unwrap_or_default();
        if !self.saving.borrow_mut().insert(id.into()) {
            return Err(fault(NOT_FOUND));
        }
        let _saved = Finally(|| {
            self.saving.borrow_mut().remove(id);
        });
        let mut entry = self.find(question_id).await?;
        if !doc_id.is_null() {
            self.data.call()("get_document", json!({ "doc_id": doc_id, "end_byte": 0 }), None, None).await?;
        }
        let event = json!({ "kind": "resolution", "question_id": id, "doc_id": doc_id });
        let resolved_at = self.log.append("관리자", event).await?;
        entry["resolution"] = json!({ "resolved_at": resolved_at, "doc_id": doc_id });
        Ok(entry)
    }

    pub fn sync(&self) -> Shared<()> {
        self.log.sync()
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::shared::trial::{Asked, core, folder};
    use crate::shared::work::run;
    use crate::shared::{contracts, files, json};

    #[test]
    fn bad_answers_of_all_pcs_are_reviewed_in_order_and_each_decision_is_written_once() {
        run(async {
            let (_home, home) = folder();
            let office = files::join(&home, "office");
            let questions = files::join(&office, "questions");
            let search = core(|asked: Asked| async move {
                if asked.op == "search_documents" {
                    assert_eq!(asked.input["question"], "숲은 어디인가요?");
                    return Ok(json!({ "documents": [] }));
                }
                assert_eq!((&*asked.op, &asked.input["end_byte"]), ("get_document", &json!(0)));
                if asked.input["doc_id"] == 7 { Ok(json!({})) } else { Err(fault(NOT_FOUND)) }
            });
            let reviews = Reviews::new(&home, &office, Archive::new(&home, &home, search));
            assert!(reviews.list().await.unwrap_err().is("no_server"));
            fs::create_dir(&office).unwrap();
            fs::write(files::join(&office, contracts::parts_pointer()), "{}").unwrap();
            assert!(reviews.list().await.unwrap().is_empty());
            // A log that cannot be read is not an empty one.
            fs::write(&questions, "").unwrap();
            assert!(reviews.list().await.unwrap_err().is("no_server"));
            fs::remove_file(&questions).unwrap();
            fs::create_dir(&questions).unwrap();
            for (pc, hour, rating) in [("a", 12, "bad"), ("b", 11, "bad"), ("c", 10, "good")] {
                let at = format!("2026-01-01T{hour}:00:00Z");
                let question = json!({
                    "pc": pc, "person": pc, "at": at, "question_id": pc, "kind": "question", "conversation_id": pc,
                    "question": "어디인가요?", "standalone": "숲은 어디인가요?", "database_version": "v1",
                    "read_up_to": "2026-01-01", "status": "no_match", "ai_program": null, "sentences": [], "sources": [],
                });
                let rating =
                    json!({ "pc": pc, "person": pc, "at": at, "question_id": pc, "kind": "rating", "rating": rating });
                let file = files::join(&questions, &format!("2026-01-01_{pc}.jsonl"));
                fs::write(file, format!("{question}\n{rating}\n")).unwrap();
            }
            let ids: Vec<_> = reviews.list().await.unwrap().iter().map(|entry| entry["question_id"].clone()).collect();
            assert_eq!(ids, ["b", "a"]);
            let (a, b) = (json!("a"), json!("b"));
            assert!(reviews.candidates(&json!("c")).await.unwrap_err().is("not_found"));
            assert_eq!(reviews.candidates(&b).await.unwrap(), json!({ "documents": [] }));
            assert!(reviews.resolve(&b, &json!(8)).await.unwrap_err().is("not_found"));
            let (seven, none) = (json!(7), Value::Null);
            let (first, duplicate) = tokio::join!(reviews.resolve(&b, &seven), reviews.resolve(&b, &none));
            assert!(first.is_ok() && duplicate.unwrap_err().is("not_found"));
            assert!(reviews.candidates(&b).await.unwrap_err().is("not_found"));
            let last = reviews.resolve(&a, &none).await.unwrap();
            reviews.sync().await.unwrap();
            assert!(reviews.list().await.unwrap().is_empty());

            let locate = Rc::new(move || futures_util::future::ready(office.clone()).boxed_local());
            let other = Log::new(&files::join(&home, "other-pc"), "", locate).list_all().await.unwrap();
            let decided: Vec<_> = other.iter().map(|entry| entry["resolution"].get("doc_id").cloned()).collect();
            assert_eq!(decided, [Some(Value::Null), Some(json!(7)), None]);
            let mut rows = Vec::new();
            for file in fs::read_dir(&questions).unwrap() {
                let text = fs::read_to_string(file.unwrap().path()).unwrap();
                rows.extend(text.lines().map(|line| json::parse(line).unwrap()));
            }
            rows.retain(|row| row["kind"] == "resolution");
            assert_eq!(rows.len(), 2);
            let a = rows.iter().find(|row| row["question_id"] == "a").unwrap();
            assert_eq!(a["at"], last["resolution"]["resolved_at"]);
            assert!(rows.iter().all(|row| contracts::question_log().fits(row)));
        });
    }
}
