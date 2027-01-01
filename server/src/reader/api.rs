//! What a staff PC can ask: its settings, its data, questions and their log. Everything else is the core's.

use std::cell::{Cell, RefCell};
use std::env;
use std::rc::Rc;
use std::time::Duration;

use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;
use serde_json::{Value, json};
use tokio::task::{AbortHandle, spawn_local};

use super::answers::{Answers, RUNNING};
use super::connection::program;
use super::database::Database;
use super::diagnostics::Diagnostics;
use super::folders::valid_folders;
use super::publication::publication;
use super::questions::{conversations, history, page};
use crate::shared::core::{Call, Progress};
use crate::shared::daily::Locate;
use crate::shared::fault::{BAD_INPUT, Fault, fault};
use crate::shared::http::Handler;
use crate::shared::log::Log;
use crate::shared::names::is_space;
use crate::shared::open::open_file;
use crate::shared::work::{Shared, later};
use crate::shared::{files, settings};

const SHORTEST_WAIT: Duration = Duration::from_secs(60);
const LONGEST_WAIT: Duration = Duration::from_secs(3600);

pub struct Reader {
    home: String,
    file: String,
    call: Call,
    settings: RefCell<Value>,
    locate: Rc<RefCell<Locate>>,
    log: RefCell<Rc<Log>>,
    pub report: Rc<Diagnostics>,
    database: Rc<Database>,
    answers: Rc<Answers>,
    quitting: Cell<bool>,
    retry: RefCell<Option<AbortHandle>>,
    wait: Cell<Duration>,
}

fn text(value: &Value, key: &str) -> String {
    value[key].as_str().unwrap_or_default().into()
}

impl Reader {
    pub fn new(home: &str, call: Call) -> Result<Rc<Self>, Fault> {
        let set = |name: &str| env::var(name).unwrap_or_default();
        let file = files::join(home, "settings.json");
        let settings = settings::read(&file)?;
        let settings =
            settings.unwrap_or_else(|| json!({ "person": "", "database_folder": set("KNOWTHINGS_DATABASE_FOLDER") }));
        let folder = text(&settings, "database_folder");
        let locate = publication(home, &folder)?;
        let log = Log::new(home, &folder, locate.clone());
        let locate = Rc::new(RefCell::new(locate));
        let current = locate.clone();
        let report = Diagnostics::new(home, Rc::new(move || (current.borrow().clone())()));
        let database = Database::new(home, call.clone(), &set("KNOWTHINGS_MODEL_ADDRESS"), report.clone());
        let data = database.clone();
        let answers = Answers::new(call.clone(), report.clone(), move || data.partial());
        Ok(Rc::new(Reader {
            home: home.into(),
            file,
            call,
            settings: settings.into(),
            locate,
            log: log.into(),
            report,
            database,
            answers,
            quitting: Cell::default(),
            retry: RefCell::default(),
            wait: Cell::new(SHORTEST_WAIT),
        }))
    }

    /// Whether the program can quit now. From then on it takes no new work.
    pub fn prepare_quit(&self) -> bool {
        if self.answers.busy() {
            return false;
        }
        self.quitting.set(true);
        self.database.quit();
        true
    }

    /// Ends when the data that is here is open.
    pub fn restore(&self) -> Shared<()> {
        self.answers.forget();
        self.database.restore()
    }

    fn locate(&self) -> LocalBoxFuture<'static, String> {
        (self.locate.borrow().clone())()
    }

    /// Follows the publication. Only a lost connection is tried again before the next hour.
    fn copy(self: &Rc<Self>, progress: Option<Progress>) -> LocalBoxFuture<'static, Result<Value, Fault>> {
        let (arrived, done) = self.database.update(self.locate.borrow().clone(), progress);
        let reader = self.clone();
        spawn_local(async move {
            let done = done.await;
            if let Some(retry) = reader.retry.take() {
                retry.abort();
            }
            match done {
                Ok(()) => reader.wait.set(SHORTEST_WAIT),
                Err(fault) if fault.is("no_server") => {
                    let again = reader.clone();
                    let retry = later(reader.wait.get(), move || {
                        again.wait.set((again.wait.get() * 2).min(LONGEST_WAIT));
                        again.refresh();
                    });
                    reader.retry.replace(Some(retry));
                }
                Err(_) => {}
            }
        });
        arrived
    }

    /// Brings everything up to date with the publication folder, without anybody waiting for it.
    pub fn refresh(self: &Rc<Self>) {
        if self.quitting.get() {
            return;
        }
        drop(self.report.sync());
        let settings = self.settings.borrow().clone();
        if text(&settings, "person").is_empty() || text(&settings, "database_folder").is_empty() {
            return;
        }
        drop(self.copy(None));
        drop(self.log.borrow().sync());
    }

    fn change_settings(self: &Rc<Self>, input: Value) -> Result<Value, Fault> {
        let folder = text(&input, "database_folder");
        if !valid_folders(&folder) || text(&input, "person").trim_matches(is_space).is_empty() {
            return Err(fault(BAD_INPUT));
        }
        let changed = folder != text(&self.settings.borrow(), "database_folder");
        if changed && self.database.busy() {
            return Err(fault(RUNNING));
        }
        settings::save(&self.file, &input)?;
        self.answers.forget();
        self.settings.replace(input.clone());
        if changed {
            let locate = publication(&self.home, &folder)?;
            self.locate.replace(locate.clone());
            drop(self.report.sync());
            self.log.replace(Log::new(&self.home, &folder, locate));
            if !self.database.state()["database_version"].is_null() {
                self.refresh();
            }
        }
        Ok(input)
    }

    async fn run(self: Rc<Self>, op: &'static str, input: Value, progress: Progress) -> Result<Value, Fault> {
        if self.quitting.get() {
            return Err(fault(RUNNING));
        }
        let person = text(&self.settings.borrow(), "person");
        let log = self.log.borrow().clone();
        match op {
            "get_settings" => Ok(self.settings.borrow().clone()),
            "update_settings" => self.change_settings(input),
            "get_connection" => {
                let (ai_program, folder) = tokio::join!(program(), self.locate());
                if !folder.is_empty() {
                    drop(self.report.sync());
                    drop(log.sync());
                }
                Ok(json!({ "ai_program": ai_program, "file_server": !folder.is_empty() }))
            }
            "get_database" => {
                self.database.known().await;
                Ok(self.database.state())
            }
            "copy_database" => self.copy(Some(progress)).await,
            "open_file" => open_file(&self.call, &input, &self.locate().await).await,
            "list_questions" => page(log.list().await, &input),
            "list_conversations" => Ok(conversations(&log.list().await, &person)),
            "get_conversation" => {
                self.answers.forget();
                Ok(json!({ "entries": history(log.list().await, &person, &text(&input, "conversation_id"))? }))
            }
            "update_answer" => log.rate(&person, &text(&input, "question_id"), &text(&input, "rating")).await,
            "stop_answer" => self.answers.stop(&text(&input, "request_id")).await,
            "create_answer" => {
                if person.is_empty() || text(&self.settings.borrow(), "database_folder").is_empty() {
                    return Err(fault(BAD_INPUT));
                }
                self.answers.clone().ask(person, log, input, progress).await
            }
            op => (self.call)(op, input, None, None).await,
        }
    }

    pub fn handler(self: &Rc<Self>) -> Handler {
        let reader = self.clone();
        self.report.monitor(Rc::new(move |op, input, progress| reader.clone().run(op, input, progress).boxed_local()))
    }
}

#[cfg(test)]
mod tests;
