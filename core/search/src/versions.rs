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
use search::reader::{Language, Reader, load_model};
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
    /// The data of this PC was opened, or cannot be.
    opened: bool,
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

    /// Opens the store of this PC, and the version in it that can answer. Says which one it is before
    /// that takes its time.
    pub fn open(&self, home: &Path, kiwi_dir: &Path, say: impl Fn(Value)) -> Result<Value> {
        let open = || {
            let store = Store::open(home)?;
            let mut version = store.current();
            if let Some(v) = &version
                && !View::new(store.clone(), v.clone()).holds(v.version.part("first")?)
            {
                version = None;
            }
            say(state(version.as_deref()));
            let analyzer = Arc::new(Analyzer::load(kiwi_dir)?);
            self.now().data = Some((store, analyzer));
            version.map_or(Ok(()), |v| self.switch(v))
        };
        let result = open();
        self.now().opened = true;
        result.map(|()| self.state())
    }

    /// What needs the data waits for `open`, which the server asks for first.
    fn wait_until_open(&self) -> Result<()> {
        wait(|| Ok(!self.now().opened), &self.closing, || {})
    }

    /// `model` is its name in the pointer of a version, unpacked. It is read while the data opens.
    pub fn load_model(&self, model: &str, file: &Path, tokenizer: &Path) -> Result<()> {
        let loaded = load_model(file, tokenizer)?;
        self.wait_until_open()?;
        self.language(model)?.take_model(loaded);
        Ok(())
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
        let mut state = state(now.active.as_ref().map(|d| d.store.adopted()));
        if let Some((version, progress)) = &now.copying {
            state["copying"] = version.as_str().into();
            state["progress"] = progress.clone();
        }
        state
    }

    pub fn active(&self) -> Result<Arc<Database>> {
        self.wait_until_open()?;
        self.now().active.clone().context("no_database")
    }

    /// The parts of a version that is not in use any more, for a citation of that time.
    pub fn earlier(&self, version: &str) -> Result<Packed> {
        let store = self.store()?;
        let version = store.named(version).context("not_found")?;
        Packed::open(View::new(store, version))
    }

    /// Waits until a version can answer, while one opens or is on its way. For one that opens the
    /// screen has the words of the model: the search is not ready yet.
    pub fn wait_for_data(&self, stop: &AtomicBool, say: impl Fn(Value)) -> Result<()> {
        wait(|| Ok(!self.now().opened), stop, || say(wait_for("model")))?;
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

/// What `DatabaseState` of the reader's API says of the version that answers.
fn state(version: Option<&Adopted>) -> Value {
    let head = version.map(|v| &v.version.head);
    let mut state = json!({
        "database_version": version.map(|v| &v.pointer.version),
        "built_at": head.map(|h| &h.built_at),
        "read_up_to": head.map(|h| &h.read_up_to),
        "copying": null,
        "progress": null,
    });
    if version.is_some_and(|v| !v.complete()) {
        state["partial"] = true.into();
    }
    state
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_question_waits_for_the_opening_data_and_ends_with_it() -> Result<()> {
        let (versions, go) = (&Versions::default(), AtomicBool::new(false));
        let ask = |stop: &AtomicBool| {
            let said = Mutex::new(Vec::new());
            let result = versions.wait_for_data(stop, |v| said.lock().unwrap().push(v));
            (said.into_inner().unwrap(), result.unwrap_err().to_string())
        };
        assert_eq!(ask(&AtomicBool::new(true)), (vec![wait_for("model")], "stopped".into()));

        let home = tempfile::tempdir()?;
        std::thread::scope(|scope| {
            let question = scope.spawn(|| ask(&go));
            let tool = scope.spawn(|| versions.active().err().unwrap().to_string());
            std::thread::sleep(Duration::from_millis(100));
            assert!(!question.is_finished() && !tool.is_finished());
            // Without the analyzer nothing can be opened, but which version it would be is said.
            let said = Mutex::new(Vec::new());
            assert!(versions.open(home.path(), &home.path().join("none"), |v| said.lock().unwrap().push(v)).is_err());
            assert_eq!(said.into_inner().unwrap(), [state(None)]);
            assert_eq!(question.join().unwrap(), (vec![wait_for("model")], "no_database".into()));
            assert_eq!(tool.join().unwrap(), "no_database");
        });
        Ok(())
    }

    #[test]
    fn the_end_of_the_program_ends_the_wait() {
        let versions = Versions::default();
        versions.close();
        assert_eq!(versions.active().err().unwrap().to_string(), "stopped");
    }
}
