//! What the program answers from: the version of the parts in use, and the copy that brings the next.

use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use anyhow::{Context, Error, Result, anyhow, ensure};
use common::analyzer::Analyzer;
use parts::Trouble;
use parts::store::{Adopted, Store, View};
use search::packed::Packed;
use search::reader::{Language, Reader};
use search::settings::Settings;
use serde_json::{Value, json};

pub type Database = Reader<Packed>;

/// The step of a question for which something has to arrive first.
fn wait_for(what: &str) -> Value {
    json!({"step": "wait", "for": what})
}

#[derive(Default)]
pub struct Versions {
    now: Mutex<Now>,
    closing: AtomicBool,
}

#[derive(Default)]
struct Now {
    data: Option<(Arc<Store>, Arc<Analyzer>)>,
    /// By the name of the meaning model, which can change from one version to the next.
    languages: HashMap<String, Arc<Language>>,
    active: Option<Arc<Database>>,
    following: bool,
    /// The version that arrives, and its progress.
    copying: Option<(String, Value)>,
    /// Why the last copy ended.
    trouble: Option<Trouble>,
}

impl Versions {
    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().unwrap()
    }

    /// Opens the store of this PC, and the version in it that can answer.
    pub fn open(&self, home: &Path, kiwi_dir: &Path) -> Result<Value> {
        let (store, analyzer) = (Store::open(home)?, Arc::new(Analyzer::load(kiwi_dir)?));
        self.now().data = Some((store.clone(), analyzer));
        if let Some(version) = store.current() {
            let view = View::new(store, version.clone());
            if view.holds(view.version().part("first")?) {
                self.switch(version)?;
            }
        }
        Ok(self.state())
    }

    /// `model` is its name in the pointer of a version, unpacked.
    pub fn load_model(&self, model: &str, file: &Path, tokenizer: &Path) -> Result<()> {
        self.language(model)?.load_model(file, tokenizer)
    }

    fn language(&self, model: &str) -> Result<Arc<Language>> {
        let now = &mut *self.now();
        let (_, analyzer) = now.data.as_ref().context("no_database")?;
        Ok(now.languages.entry(model.into()).or_insert_with(|| Arc::new(Language::new(analyzer.clone()))).clone())
    }

    fn store(&self) -> Result<Arc<Store>> {
        Ok(self.now().data.as_ref().context("no_database")?.0.clone())
    }

    fn switch(&self, version: Arc<Adopted>) -> Result<()> {
        let language = self.language(version.pointer.model.unpacked())?;
        let packed = Packed::open(View::new(self.store()?, version))?;
        let database = Reader::open(Box::new(packed), language, Settings::default())?;
        self.now().active = Some(Arc::new(database));
        Ok(())
    }

    /// Follows the publication. A PC without a complete version goes on with the new one as soon as
    /// its first part is there, any other when it is complete. Returns the bytes received.
    pub fn copy(&self, folder: &Path, say: impl Fn(Value)) -> Result<u64> {
        let store = self.store()?;
        self.now().following = true;
        let catch_up = || {
            let version = store.current().context("no_database")?;
            let used = self.now().active.as_ref().is_some_and(|d| d.store.version() == version.pointer.version);
            if used { Ok(()) } else { self.switch(version) }
        };
        // when it began, what was missing, what counts as the whole, and the percent said last
        let mut began: Option<(Instant, u64, u64, u64)> = None;
        let mut received = 0;
        let result = store.follow(folder, |p| {
            ensure!(!self.closing.load(Ordering::Acquire), "stopped");
            if began.is_none() {
                catch_up()?;
            }
            let whole = || if store.current().is_some_and(|v| v.complete()) { p.left } else { p.total };
            let (start, missing, whole, said) = began.get_or_insert_with(|| (Instant::now(), p.left, whole(), u64::MAX));
            received = *missing - p.left;
            let percent = 100 * (*whole - p.left) / (*whole).max(1);
            if *missing == 0 || percent == *said {
                return Ok(());
            }
            *said = percent;
            let mut progress = json!({"what": "documents", "percent": percent});
            let seconds = start.elapsed().as_secs_f64();
            if received > 0 && seconds > 1.0 {
                let left = p.left as f64 * seconds / received as f64;
                progress["minutes_left"] = ((left / 60.0).ceil() as u64).max(1).into();
            }
            self.now().copying = store.newest().map(|v| (v.pointer.version.clone(), progress));
            say(self.state());
            Ok(())
        });
        let result = result.and_then(|version| {
            catch_up()?;
            self.now().languages.retain(|model, _| model == version.pointer.model.unpacked());
            Ok(received)
        });
        let mut now = self.now();
        (now.following, now.copying) = (false, None);
        now.trouble = result.as_ref().err().and_then(|e| e.downcast_ref()).copied();
        result
    }

    /// Ends the copy. The next one goes on from there.
    pub fn close(&self) {
        self.closing.store(true, Ordering::Release);
    }

    /// `DatabaseState` of the reader's API.
    pub fn state(&self) -> Value {
        let now = self.now();
        let head = now.active.as_ref().map(|d| (d.store.version(), d.store.head()));
        let (version, progress) = now.copying.clone().unzip();
        let mut state = json!({
            "database_version": head.map(|h| h.0),
            "built_at": head.map(|h| &h.1.built_at),
            "read_up_to": head.map(|h| &h.1.read_up_to),
            "copying": version,
            "progress": progress,
        });
        if now.active.as_ref().is_some_and(|d| !d.store.complete()) {
            state["partial"] = true.into();
        }
        state
    }

    pub fn active(&self) -> Result<Arc<Database>> {
        self.now().active.clone().context("no_database")
    }

    /// The parts of a version that is not in use any more, for a citation of that time.
    pub fn earlier(&self, version: &str) -> Result<Packed> {
        let store = self.store()?;
        let version = store.named(version).context("not_found")?;
        Packed::open(View::new(store, version))
    }

    /// Waits until a version can answer, while one is on its way.
    pub fn wait_for_data(&self, stop: &AtomicBool, say: impl Fn(Value)) -> Result<()> {
        let missing = || {
            let now = self.now();
            ensure!(now.active.is_some() || now.following, now.trouble.map_or_else(|| anyhow!("no_database"), Error::new));
            Ok(now.active.is_none())
        };
        wait(missing, stop, || say(wait_for("data")))
    }

    /// Waits for the meaning model of the version in use, at most until `end`.
    pub fn wait_for_model(&self, end: Option<Instant>, stop: &AtomicBool, say: impl Fn(Value)) -> Result<()> {
        let missing = || Ok(!self.active()?.knows_meaning() && end.is_none_or(|end| Instant::now() < end));
        wait(missing, stop, || say(wait_for("model")))
    }
}

fn wait(missing: impl Fn() -> Result<bool>, stop: &AtomicBool, say: impl Fn()) -> Result<()> {
    if missing()? {
        say();
        while missing()? {
            ensure!(!stop.load(Ordering::Acquire), "stopped");
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    Ok(())
}
