//! The update of the data: one at a time, stopped and gone on with, and how far it is over all its attempts.

use std::cell::{Cell, RefCell};
use std::io;
use std::rc::Rc;
use std::time::Duration;

use serde_json::{Value, json};
use tokio::sync::oneshot;
use tokio::task::spawn_local;

use crate::shared::core::{Call, Progress, Reply, next_id};
use crate::shared::fault::{Fault, NOT_FOUND, fault};
use crate::shared::work::{Shared, begin, later};
use crate::shared::{files, settings};

const ROOM: u64 = 15 << 30;
const SECOND: Duration = Duration::from_secs(1);

/// How much room there is on the drive that the update writes to.
pub type Free = Box<dyn Fn() -> io::Result<u64>>;

pub struct Updates {
    file: String,
    call: Call,
    free: Free,
    /// The folders of the settings. What was done for others does not count.
    folders: Box<dyn Fn() -> String>,
    published: Box<dyn Fn()>,
    scope: RefCell<String>,
    run: RefCell<Value>,
    target: RefCell<Option<String>>,
    preview: RefCell<Option<Shared<Value>>>,
}

struct Attempt {
    target: String,
    /// What the attempts before this one have done.
    base: RefCell<Value>,
    /// Why this program stops it.
    no_room: RefCell<Option<Fault>>,
    plan: Cell<Option<oneshot::Sender<Result<Value, Fault>>>>,
}

fn empty() -> Value {
    json!({
        "state": "none", "step": "list", "files_done": 0, "files_to_do": 0, "seconds_left": 0, "read": 0, "failed": [],
    })
}

fn number(run: &Value, key: &str) -> i64 {
    run[key].as_i64().unwrap_or_default()
}

fn list(run: &Value, key: &str) -> Vec<Value> {
    run[key].as_array().cloned().unwrap_or_default()
}

impl Attempt {
    /// The core reports each attempt from zero. Its snapshots already include earlier batches.
    fn cumulative(&self, mut next: Value) -> Value {
        let base = self.base.borrow();
        let done = number(&base, "files_done");
        if done == 0 {
            return next;
        }
        for (key, before) in [("files_done", done), ("files_to_do", done), ("read", number(&base, "read"))] {
            next[key] = (before + number(&next, key)).into();
        }
        for key in ["failed", "partial"] {
            next[key] = [list(&base, key), list(&next, key)].concat().into();
        }
        next
    }

    /// A failure read again must not count twice. Its new result comes with this attempt.
    fn forget(&self, retry: &[Value]) {
        let mut base = self.base.borrow_mut();
        let done = number(&base, "files_done");
        if done == 0 {
            return;
        }
        let before = list(&base, "failed");
        let failed: Vec<_> = before.iter().filter(|failed| !retry.contains(&failed["path"])).cloned().collect();
        base["files_done"] = (done - (before.len() - failed.len()) as i64).into();
        base["failed"] = failed.into();
    }
}

impl Updates {
    pub fn new(
        home: &str,
        call: Call,
        free: Free,
        folders: impl Fn() -> String + 'static,
        published: impl Fn() + 'static,
    ) -> Result<Rc<Self>, Fault> {
        let file = files::join(home, "update.json");
        let mut run = settings::read(&file)?.unwrap_or_else(empty);
        let mut scope = None;
        if let Value::Object(fields) = &mut run {
            scope = fields.shift_remove("scope").and_then(|scope| scope.as_str().map(str::to_owned));
        }
        if run["state"] == "running" {
            run["state"] = "stopped".into();
            run["seconds_left"] = 0.into();
        }
        Ok(Rc::new(Updates {
            file,
            call,
            free,
            scope: scope.unwrap_or_else(&folders).into(),
            folders: Box::new(folders),
            published: Box::new(published),
            run: run.into(),
            target: RefCell::default(),
            preview: RefCell::default(),
        }))
    }

    pub fn current(&self) -> Value {
        if self.target.borrow().is_some() || *self.scope.borrow() == (self.folders)() {
            self.run.borrow().clone()
        } else {
            empty()
        }
    }

    pub fn stop(&self) -> Result<Reply, Fault> {
        let target = self.target.borrow().clone().ok_or_else(|| fault(NOT_FOUND))?;
        Ok((self.call)("stop", json!({ "target_id": target }), None, None))
    }

    fn room(&self) -> Result<(), Fault> {
        match (self.free)() {
            Ok(free) if free >= ROOM => Ok(()),
            Ok(_) => Err(fault(("core_failed", "작업 드라이브에 15GiB 이상의 여유 공간을 확보한 뒤 다시 시도하세요."))),
            Err(_) => Err(fault(("core_failed", "작업 드라이브의 여유 공간을 확인할 수 없습니다."))),
        }
    }

    fn save(&self) -> Result<(), Fault> {
        let mut data = self.run.borrow().clone();
        data["scope"] = self.scope.borrow().as_str().into();
        settings::save(&self.file, &data)
    }

    /// Ends with the plan. The update itself goes on, whether or not somebody still waits for that.
    pub async fn start(self: &Rc<Self>, dry: bool) -> Result<Value, Fault> {
        if self.target.borrow().is_some() || !dry && self.preview.borrow().is_some() {
            return Err(fault(("update_running", "이미 업데이트를 진행하고 있습니다.")));
        }
        if dry {
            let preview = self.preview.borrow_mut().get_or_insert_with(|| self.clone().look()).clone();
            return preview.await;
        }
        self.room()?;
        let last = self.current();
        let goes_on = last["state"] == "stopped" || last["state"] == "failed";
        let (plan, planned) = oneshot::channel();
        let attempt = Rc::new(Attempt {
            target: next_id(),
            base: if goes_on { last } else { empty() }.into(),
            no_room: RefCell::default(),
            plan: Cell::new(Some(plan)),
        });
        let mut run = empty();
        run["state"] = "running".into();
        run = attempt.cumulative(run);
        run["files_to_do"] = attempt.base.borrow()["files_to_do"].clone();
        self.scope.replace((self.folders)());
        self.run.replace(run);
        self.save()?;
        self.target.replace(Some(attempt.target.clone()));
        self.clone().watch(attempt.clone());

        let (updates, this) = (self.clone(), attempt.clone());
        let progress: Progress = Rc::new(move |value| {
            if value["dry_run"] == false {
                this.forget(&list(&value, "retry"));
                if let Some(plan) = this.plan.take() {
                    // Who asked may be gone.
                    let _ = plan.send(Ok(value));
                }
            } else {
                updates.run.replace(this.cumulative(value));
            }
        });
        let target = Some(attempt.target.clone());
        let result = (self.call)("update_database", json!({ "dry_run": false }), Some(progress), target);
        let updates = self.clone();
        spawn_local(async move {
            let result = match result.await {
                Ok(result) => attempt.cumulative(result),
                Err(error) => {
                    let mut run = updates.run.borrow().clone();
                    run["state"] = "failed".into();
                    run["seconds_left"] = 0.into();
                    run["error"] = error.to_json();
                    run
                }
            };
            updates.finish(&attempt, result);
        });
        planned.await.unwrap_or_else(|_| Err(fault(NOT_FOUND)))
    }

    /// What an update would do, asked once for everyone who waits for it.
    fn look(self: Rc<Self>) -> Shared<Value> {
        let plan = (self.call)("update_database", json!({ "dry_run": true }), None, None);
        begin(async move {
            let plan = plan.await;
            self.preview.take();
            plan
        })
    }

    /// Stops the attempt when the room runs out, and tries that again when the stop did not arrive.
    fn watch(self: Rc<Self>, attempt: Rc<Attempt>) {
        later(SECOND, move || {
            if self.target.borrow().as_ref() != Some(&attempt.target) {
                return;
            }
            let was_fine = attempt.no_room.borrow().is_none();
            if was_fine
                && let Err(error) = self.room()
                && let Ok(stopped) = self.stop()
            {
                attempt.no_room.replace(Some(error));
                let attempt = attempt.clone();
                spawn_local(async move {
                    if stopped.await.is_err() {
                        attempt.no_room.take();
                    }
                });
            }
            self.watch(attempt);
        });
    }

    fn finish(&self, attempt: &Attempt, mut result: Value) {
        if result["state"] == "done" {
            (self.published)();
        }
        self.target.take();
        // Publication can win the race with a stop. Respect its terminal result.
        if result["state"] == "stopped"
            && let Some(error) = attempt.no_room.take()
        {
            result["state"] = "failed".into();
            result["error"] = error.to_json();
        }
        // A stop during listing can arrive before the plan.
        if let Some(plan) = attempt.plan.take() {
            let stopped = || fault(("stopped", "업데이트를 멈췄습니다."));
            let _ = plan.send(Err(result.get("error").map_or_else(stopped, Fault::read)));
        }
        self.run.replace(result);
        if self.save().is_err() {
            eprintln!("업데이트 결과를 저장할 수 없습니다.");
        }
    }
}

#[cfg(test)]
mod tests;
