//! One question, from its request to its entry in the log.

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use futures_util::FutureExt;
use serde_json::{Value, json};
use tokio::task::spawn_local;

use super::diagnostics::{Diagnostics, Timing};
use super::questions::history;
use crate::shared::core::{Call, Progress, Reply};
use crate::shared::fault::{BAD_INPUT, Fault, NOT_FOUND, Said, fault};
use crate::shared::log::{Log, question_id};
use crate::shared::work::Finally;

pub const RUNNING: Said = ("request_running", "이미 진행 중인 요청이 있습니다.");

/// The one conversation that the AI program still remembers, with its asker and log. A question of any other conversation
/// brings its history from the log.
struct Live {
    id: Value,
    person: String,
    log: Rc<Log>,
}

/// A question on its way.
struct Asked {
    person: String,
    log: Rc<Log>,
    input: Value,
    timing: Timing,
    /// The question as it reads without the conversation before it.
    standalone: RefCell<Option<Value>>,
    /// The conversation after the first answer, when the AI wrote that one.
    draft: RefCell<Option<Rc<Live>>>,
    /// Whether a first answer is on the screen that says something.
    shown: Cell<bool>,
}

pub struct Answers {
    call: Call,
    report: Rc<Diagnostics>,
    partial: Rc<dyn Fn() -> bool>,
    /// How each request is stopped.
    pending: RefCell<HashMap<String, Rc<dyn Fn() -> Reply>>>,
    /// Requests whose first answer is out and in the log. They must not keep the program from quitting.
    drafted: RefCell<HashSet<String>>,
    live: RefCell<Option<Rc<Live>>>,
}

fn is_same(one: &Option<Rc<Live>>, other: &Option<Rc<Live>>) -> bool {
    match (one, other) {
        (Some(one), Some(other)) => Rc::ptr_eq(one, other),
        (one, other) => one.is_none() && other.is_none(),
    }
}

impl Asked {
    fn live(&self, answer: &Value) -> Option<Rc<Live>> {
        let live =
            || Live { id: answer["conversation_id"].clone(), person: self.person.clone(), log: self.log.clone() };
        (!answer["ai_program"].is_null()).then(|| Rc::new(live()))
    }

    /// The entry of the log for an answer.
    fn event(&self, answer: &Value) -> Value {
        let said =
            answer.as_object().into_iter().flatten().filter(|(key, _)| !matches!(key.as_str(), "can_widen" | "found"));
        let mut event: Value =
            said.map(|(key, value)| (key.clone(), value.clone())).collect::<serde_json::Map<_, _>>().into();
        event["kind"] = "question".into();
        event["question"] = self.input["question"].clone();
        if let Some(standalone) = &*self.standalone.borrow() {
            event["standalone"] = standalone.clone();
        }
        if let Some(widen) = self.input.get("widen") {
            event["widen_of"] = widen.clone();
        }
        event
    }
}

impl Answers {
    pub fn new(call: Call, report: Rc<Diagnostics>, partial: impl Fn() -> bool + 'static) -> Rc<Self> {
        Rc::new(Answers {
            call,
            report,
            partial: Rc::new(partial),
            pending: RefCell::default(),
            drafted: RefCell::default(),
            live: RefCell::default(),
        })
    }

    /// The next question brings its history along.
    pub fn forget(&self) {
        self.live.take();
    }

    pub fn busy(&self) -> bool {
        self.pending.borrow().len() > self.drafted.borrow().len()
    }

    pub async fn stop(&self, request_id: &str) -> Result<Value, Fault> {
        let cancel = self.pending.borrow().get(request_id).cloned();
        cancel.ok_or_else(|| fault(NOT_FOUND))?().await
    }

    pub async fn ask(
        self: Rc<Self>,
        person: String,
        log: Rc<Log>,
        input: Value,
        progress: Progress,
    ) -> Result<Value, Fault> {
        let request_id = input["request_id"].as_str().unwrap_or_default().to_owned();
        if self.pending.borrow().contains_key(&request_id) {
            return Err(fault(RUNNING));
        }
        let id = question_id();
        let timing = self.report.question(&id, self.partial.clone());
        let stopped = Rc::new(Cell::new(false));
        let stop = stopped.clone();
        let cancel = move || {
            stop.set(true);
            async { Ok(json!({})) }.boxed_local()
        };
        self.pending.borrow_mut().insert(request_id.clone(), Rc::new(cancel));
        let _ended = Finally(|| {
            self.pending.borrow_mut().remove(&request_id);
            self.drafted.borrow_mut().remove(&request_id);
        });
        let (standalone, draft, shown) = (RefCell::default(), RefCell::default(), Cell::default());
        let asked = Rc::new(Asked { person, log, input, timing, standalone, draft, shown });
        let answered = self.answer(&request_id, &id, &asked, &stopped, progress).await;
        asked.timing.finish(answered.as_ref(), false);
        answered
    }

    async fn answer(
        self: &Rc<Self>,
        request_id: &str,
        question_id: &str,
        asked: &Rc<Asked>,
        stopped: &Cell<bool>,
        progress: Progress,
    ) -> Result<Value, Fault> {
        let (conversation, widen) = (asked.input.get("conversation_id"), asked.input.get("widen"));
        let is_remembered = |live: &Rc<Live>| {
            Some(&live.id) == conversation && live.person == asked.person && Rc::ptr_eq(&live.log, &asked.log)
        };
        let remembered = self.live.borrow().as_ref().is_some_and(is_remembered);
        let entries = match conversation.and_then(Value::as_str) {
            Some(id) if !remembered || widen.is_some() => Some(history(asked.log.list().await, &asked.person, id)?),
            _ => None,
        };
        if stopped.get() {
            return Err(fault(("stopped", "답 쓰기를 멈췄습니다.")));
        }
        if let Some(widen) = widen {
            let original = entries.iter().flatten().find(|entry| entry["question_id"] == *widen);
            let fits =
                |entry: &Value| entry["status"] == "not_in_passages" && entry["question"] == asked.input["question"];
            if !original.is_some_and(fits) {
                return Err(fault(BAD_INPUT));
            }
        }
        self.forget();
        let (call, target) = (self.call.clone(), question_id.to_owned());
        let cancel = move || call("stop", json!({ "target_id": target }), None, None);
        self.pending.borrow_mut().insert(request_id.into(), Rc::new(cancel));
        let mut input = json!({ "request": asked.input, "question_id": question_id });
        if let Some(entries) = entries {
            input["history"] = entries.into();
        }
        let (answers, follows, request) = (self.clone(), asked.clone(), request_id.to_owned());
        let hear = move |step| answers.hear(&request, &follows, step, &progress);
        let answer = (self.call)("create_answer", input, Some(Rc::new(hear)), Some(question_id.into())).await?;
        // The AI wrote the first answer but not this one, so the first one stays, as after an error.
        if let Some(status @ ("ai_failed" | "ai_late")) = answer["status"].as_str()
            && asked.shown.get()
        {
            return Err(Fault { code: Some(status.into()), ..Fault::unknown("") });
        }
        asked.timing.step("log");
        asked.log.append(&asked.person, asked.event(&answer)).await?;
        // The AI wrote this answer in a session of its own, so the conversation knows only the first one.
        if self.drafted.borrow().contains(request_id) {
            if is_same(&self.live.borrow(), &asked.draft.borrow()) {
                self.forget();
            }
        } else if let Some(live) = asked.live(&answer) {
            self.live.replace(Some(live));
        }
        Ok(answer)
    }

    /// A step on the way to the answer.
    fn hear(&self, request_id: &str, asked: &Rc<Asked>, step: Value, progress: &Progress) {
        if let Some(program) = step.get("attempted").filter(|program| !program.is_null()) {
            return asked.timing.attempt(program);
        }
        if let Some(answer) = step.get("draft").filter(|draft| !draft.is_null()) {
            asked.timing.finish(Ok(answer), true);
            asked.timing.step("wait");
            self.drafted.borrow_mut().insert(request_id.into());
            let says = answer["sentences"].as_array().is_some_and(|sentences| !sentences.is_empty());
            asked.shown.set(says || !answer["ai_program"].is_null());
            let (report, follows, event) = (self.report.clone(), asked.clone(), asked.event(answer));
            spawn_local(async move {
                if let Err(fault) = follows.log.append(&follows.person, event).await {
                    report.error(&fault);
                }
            });
            if let Some(live) = asked.live(answer) {
                self.live.replace(Some(live.clone()));
                asked.draft.replace(Some(live));
            }
            return progress(step);
        }
        asked.timing.step(step["step"].as_str().unwrap_or_default());
        if let Some(standalone) = step.get("standalone").filter(|standalone| standalone.is_string()) {
            asked.standalone.replace(Some(standalone.clone()));
        }
        progress(step);
    }
}
