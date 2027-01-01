//! The data and the meaning model on this PC. The core receives the one, this program the other.

use std::cell::{Cell, RefCell};
use std::fs;
use std::rc::Rc;
use std::time::{Duration, Instant};

use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;
use serde_json::{Value, json};
use tokio::sync::{oneshot, watch};
use tokio::task::yield_now;

use super::diagnostics::Diagnostics;
use super::model::{Packed, meaning_model};
use crate::shared::core::{Call, Progress};
use crate::shared::daily::Locate;
use crate::shared::fault::{CORE_FAILED, Fault, NO_SERVER, Said, fault};
use crate::shared::work::{Finally, Shared, aside, begin, done};
use crate::shared::{contracts, files, json};

const NO_MODEL: Said = ("no_server", "의미 모델을 내려받지 못했습니다. 인터넷 연결을 확인해 주세요.");
/// How long the model's server may say nothing.
const SILENCE: Duration = Duration::from_secs(30);

fn empty() -> Value {
    json!({ "database_version": null, "built_at": null, "read_up_to": null, "copying": null, "progress": null })
}

/// An update on its way. `arrived` ends when the folder has answered and a version can answer questions, `done` when
/// everything is on this PC.
#[derive(Clone)]
struct Running {
    arrived: Shared<()>,
    done: Shared<()>,
}

/// Tells once that a version can answer.
type First = Rc<Cell<Option<oneshot::Sender<Result<(), Fault>>>>>;

fn tell(first: &First, result: Result<(), Fault>) {
    if let Some(first) = first.take() {
        // Nobody may wait any more.
        let _ = first.send(result);
    }
}

pub struct Database {
    parts: String,
    models: String,
    /// What a reader before the packed parts left. It cannot be opened any more.
    old: String,
    call: Call,
    address: String,
    report: Rc<Diagnostics>,
    active: RefCell<Value>,
    loaded: RefCell<String>,
    /// How far the model is.
    download: RefCell<Option<Value>>,
    problem: RefCell<Option<Fault>>,
    /// True when it is known which version will answer.
    known: RefCell<watch::Receiver<bool>>,
    /// Ends when that version is open.
    opened: RefCell<Shared<()>>,
    listeners: RefCell<Vec<Progress>>,
    running: RefCell<Option<Running>>,
    quit: watch::Sender<bool>,
}

impl Database {
    pub fn new(home: &str, call: Call, address: &str, report: Rc<Diagnostics>) -> Rc<Self> {
        Rc::new(Database {
            parts: files::join(home, "parts"),
            models: files::join(home, "model"),
            old: files::join(home, "copies"),
            call,
            address: address.into(),
            report,
            active: empty().into(),
            loaded: RefCell::default(),
            download: RefCell::default(),
            problem: RefCell::default(),
            known: watch::channel(true).1.into(),
            opened: done().into(),
            listeners: RefCell::default(),
            running: RefCell::default(),
            quit: watch::channel(false).0,
        })
    }

    pub fn quit(&self) {
        self.quit.send_replace(true);
    }

    pub fn busy(&self) -> bool {
        self.running.borrow().is_some()
    }

    pub async fn known(&self) {
        let mut known = self.known.borrow().clone();
        // Who would tell is gone: nothing more comes.
        let _ = known.wait_for(|known| *known).await;
    }

    /// What ends because the program quits has not failed.
    fn failed(&self, fault: &Fault) {
        if !*self.quit.borrow() {
            self.report.error(fault);
        }
    }

    pub fn state(&self) -> Value {
        let mut state = self.active.borrow().clone();
        if let Some(download) = &*self.download.borrow()
            && state["progress"].is_null()
        {
            state["copying"] = download["copying"].clone();
            state["progress"] = download["progress"].clone();
        }
        if let Some(problem) = &*self.problem.borrow() {
            state["problem"] = problem.to_json();
        }
        state
    }

    /// Whether a part of the data is still read from the file server.
    pub fn partial(&self) -> bool {
        self.active.borrow()["partial"] == true
    }

    fn heard(&self) {
        let progress = self.state()["progress"].take();
        if !progress.is_null() {
            let listeners = self.listeners.borrow().clone();
            listeners.iter().for_each(|listener| listener(progress.clone()));
        }
    }

    async fn load(&self, path: &str) -> Result<(), Fault> {
        let model = files::name(path);
        if *self.loaded.borrow() != model {
            (self.call)("load_model", json!({ "model": model, "model_file": path }), None, None).await?;
            self.loaded.replace(model.into());
        }
        Ok(())
    }

    fn models(&self) -> Result<Vec<String>, Fault> {
        let mut names = Vec::new();
        for entry in fs::read_dir(files::exact(&self.models))? {
            names.push(entry?.file_name().to_string_lossy().into_owned());
        }
        Ok(names)
    }

    /// Opens what is on this PC, data and model side by side. What cannot be opened is received again.
    pub fn restore(self: &Rc<Self>) -> Shared<()> {
        self.active.replace(empty());
        self.loaded.take();
        let (first, known) = watch::channel(false);
        self.known.replace(known);
        let first = Rc::new(first);
        let (database, told) = (self.clone(), first.clone());
        let progress = move |state| {
            database.active.replace(state);
            told.send_replace(true);
        };
        let opening = (self.call)("open_database", json!({ "home": self.parts }), Some(Rc::new(progress)), None);
        let database = self.clone();
        let opened = begin(async move {
            let data = async {
                let state = opening.await.unwrap_or_else(|fault| {
                    database.failed(&fault);
                    empty()
                });
                database.active.replace(state);
                first.send_replace(true);
            };
            let model = async {
                for name in database.models().unwrap_or_default() {
                    if name.ends_with(".onnx") {
                        database.load(&files::join(&database.models, &name)).await?;
                    }
                }
                Ok(())
            };
            let ((), model) = tokio::join!(data, model);
            if let Err(fault) = model {
                database.failed(&fault);
            }
            Ok(())
        });
        drop(self.opened.replace(opened.clone()));
        opened
    }

    /// Removes the old data. While another program uses a file of it, it stays until a later update.
    fn free(self: &Rc<Self>, freed: &RefCell<Option<Shared<()>>>) {
        let old = files::exact(&self.old);
        if freed.borrow().is_some() || !old.exists() {
            return;
        }
        let database = self.clone();
        freed.replace(Some(begin(async move {
            if let Err(error) = aside(|| fs::remove_dir_all(old)).await {
                database.report.error(&error.into());
            }
            Ok(())
        })));
    }

    async fn receive_parts(self: &Rc<Self>, folder: &str, first: First) -> Result<(), Fault> {
        let is_first = self.active.borrow()["database_version"].is_null() || self.partial();
        let start = Instant::now();
        let freed: Rc<RefCell<Option<Shared<()>>>> = Rc::default();
        let (database, making_room) = (self.clone(), freed.clone());
        let progress: Progress = Rc::new(move |state| {
            // A version can answer now, so nothing needs the old data.
            database.free(&making_room);
            database.active.replace(state);
            tell(&first, Ok(()));
            database.heard();
        });
        let copy = || (self.call)("copy_database", json!({ "folder": folder }), Some(progress.clone()), None);
        let waited = async || {
            let freed = freed.borrow().clone();
            if let Some(freed) = &freed {
                let _ = freed.clone().await;
            }
            freed.is_some()
        };
        let mut received = copy().await;
        if received.as_ref().is_err_and(|fault| fault.is("no_space")) && waited().await {
            received = copy().await;
        }
        if let Ok(received) = &mut received {
            self.active.replace(received["database"].take());
            if let bytes @ 1.. = received["received_bytes"].as_u64().unwrap_or_default() {
                self.report.copy(is_first, "documents", bytes, start.elapsed());
            }
            self.free(&freed);
            waited().await;
        }
        let mut active = self.active.borrow_mut();
        active["copying"] = Value::Null;
        active["progress"] = Value::Null;
        received.map(drop)
    }

    /// The name of the model that belongs to the published version, once it is loaded.
    async fn receive_model(self: &Rc<Self>, folder: &str) -> Result<String, Fault> {
        let (version, packed) = pointer(folder).await?;
        let start = Instant::now();
        let (mut from, mut bytes) = (None, 0);
        let report = |held: u64| {
            // Below zero while a damaged file comes again from its start.
            bytes = held as i64 - *from.get_or_insert(held as i64);
            let percent = 100 * held / packed.size;
            if self.download.borrow().as_ref().is_some_and(|download| download["progress"]["percent"] == percent) {
                return;
            }
            let mut progress = json!({ "what": "search", "percent": percent });
            if bytes != 0 {
                let minutes = (packed.size - held) as f64 * start.elapsed().as_secs_f64() / bytes as f64 / 60.0;
                progress["minutes_left"] = json::number(minutes.ceil().max(1.0));
            }
            self.download.replace(Some(json!({ "copying": version, "progress": progress })));
            self.heard();
        };
        let quit = self.quit.subscribe();
        let received = meaning_model(&self.models, &self.address, &packed, &quit, SILENCE, report).await;
        self.download.take();
        let path = received.map_err(|error| {
            self.failed(&error);
            if error.is("no_space") || error.is("core_failed") { error } else { fault(NO_MODEL) }
        })?;
        if bytes > 0 {
            self.report.copy(self.loaded.borrow().is_empty(), "search", bytes as u64, start.elapsed());
        }
        self.load(&path).await?;
        Ok(files::name(&path).into())
    }

    async fn refresh(self: &Rc<Self>, folder: &str, first: First) -> Result<(), Fault> {
        if folder.is_empty() {
            return Err(fault(NO_SERVER));
        }
        self.problem.take();
        // Side by side: they come from different places.
        let parts = async {
            let received = self.receive_parts(folder, first.clone()).await;
            tell(&first, received.clone());
            received
        };
        let (model, parts) = tokio::join!(self.receive_model(folder), parts);
        // The data tells better than the model why nothing comes.
        parts?;
        let used = model?;
        for name in self.models()? {
            if name != used {
                let _ = fs::remove_file(files::exact(&files::join(&self.models, &name)));
            }
        }
        Ok(())
    }

    fn start(self: &Rc<Self>, locate: Locate) -> Running {
        let (sender, first) = oneshot::channel();
        let database = self.clone();
        let done = begin(async move {
            let _ended = Finally(|| drop(database.running.take()));
            let opened = database.opened.borrow().clone();
            let _ = opened.await;
            let folder = locate().await;
            let refreshed = database.refresh(&folder, Rc::new(Cell::new(Some(sender)))).await;
            if let Err(fault) = &refreshed {
                // Who waits for the data hears that it is there before the model's problem is known.
                yield_now().await;
                if fault.is("no_space") || fault.message == NO_MODEL.1 {
                    database.problem.replace(Some(fault.clone()));
                }
                database.failed(fault);
            }
            refreshed
        });
        let all = done.clone();
        let arrived = async {
            match first.await {
                Ok(first) => first,
                // It ended before any version could answer.
                Err(_) => all.await,
            }
        };
        Running { arrived: arrived.boxed_local().shared(), done }
    }

    /// Follows the publication, one update at a time. The first of the two tells the state when a version can answer, the
    /// second ends with the update.
    pub fn update(
        self: &Rc<Self>,
        locate: Locate,
        notify: Option<Progress>,
    ) -> (LocalBoxFuture<'static, Result<Value, Fault>>, Shared<()>) {
        let running = self.running.borrow().clone();
        let running = running.unwrap_or_else(|| {
            let running = self.start(locate);
            self.running.replace(Some(running.clone()));
            running
        });
        if let Some(notify) = &notify {
            let progress = self.state()["progress"].take();
            if !progress.is_null() {
                notify(progress);
            }
            self.listeners.borrow_mut().push(notify.clone());
        }
        let database = self.clone();
        let arrived = async move {
            let arrived = running.arrived.await;
            if let Some(notify) = notify {
                database.listeners.borrow_mut().retain(|listener| !Rc::ptr_eq(listener, &notify));
            }
            arrived.map(|()| database.state())
        };
        (arrived.boxed_local(), running.done)
    }
}

/// The published version and its model.
async fn pointer(folder: &str) -> Result<(String, Packed), Fault> {
    let path = files::exact(&files::join(folder, contracts::parts_pointer()));
    let bytes = aside(move || fs::read(path)).await?;
    let info =
        json::parse(&String::from_utf8_lossy(&bytes)).ok_or_else(|| Fault::unknown("the pointer is not JSON"))?;
    if !contracts::schema("parts.schema.json#").fits(&info) {
        return Err(fault(CORE_FAILED));
    }
    let model = &info["model"];
    let text = |value: &Value| value.as_str().unwrap_or_default().to_owned();
    let size = model["size"].as_u64().unwrap_or_default();
    Ok((text(&info["version"]), Packed { name: text(&model["name"]), size, sha256: text(&model["sha256"]) }))
}

#[cfg(test)]
mod tests;
