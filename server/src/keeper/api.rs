//! What the keeper can be asked: its settings, the update, and the bad answers. Everything else is the core's.

use std::cell::RefCell;
use std::rc::Rc;

use futures_util::FutureExt;
use serde_json::{Value, json};

use super::archive::Archive;
use super::reviews::Reviews;
use super::updates::{Free, Updates};
use crate::shared::core::{Call, Reply};
use crate::shared::fault::{BAD_INPUT, Fault, fault};
use crate::shared::files::{self, is_absolute};
use crate::shared::open::open_file;
use crate::shared::work::{Shared, begin};
use crate::shared::{json, settings};

pub struct Keeper {
    home: String,
    file: String,
    call: Call,
    settings: Rc<RefCell<Value>>,
    data: Rc<Archive>,
    log: RefCell<Rc<Reviews>>,
    update: Rc<Updates>,
}

fn publish_folder(settings: &Value) -> String {
    settings["publish_folder"].as_str().unwrap_or_default().into()
}

fn archive_folders(settings: &Value) -> &[Value] {
    settings["archive_folders"].as_array().map_or(&[], Vec::as_slice)
}

impl Keeper {
    /// `call` asks the program that updates, `search` the one that reads what is published.
    pub fn new(home: &str, models: &str, call: Call, search: Call, free: Free) -> Result<Rc<Self>, Fault> {
        let file = files::join(home, "settings.json");
        let settings = settings::read(&file)?;
        let settings =
            settings.unwrap_or_else(|| json!({ "archive_folders": [], "publish_folder": "", "spreadsheet": "" }));
        let data = Archive::new(home, models, search);
        let log = Reviews::new(home, &publish_folder(&settings), data.clone());
        let settings = Rc::new(RefCell::new(settings));
        let (chosen, current, published) = (settings.clone(), settings.clone(), data.clone());
        let folders = move || {
            let settings = chosen.borrow();
            json::text(&[&[settings["publish_folder"].clone()], archive_folders(&settings)].concat().into())
        };
        let follow = move || published.follow(publish_folder(&current.borrow()));
        let update = Updates::new(home, call.clone(), free, folders, follow)?;
        Ok(Rc::new(Keeper { home: home.into(), file, call, settings, data, log: log.into(), update }))
    }

    pub fn sync(&self) {
        drop(self.log.borrow().sync());
    }

    /// Tells the core the settings.
    pub fn configure(&self) -> Shared<()> {
        let configured = (self.call)("configure", self.settings.borrow().clone(), None, None);
        begin(async { configured.await.map(drop) })
    }

    pub fn open(&self) -> Shared<()> {
        self.data.open(publish_folder(&self.settings.borrow()))
    }

    async fn change_settings(&self, input: Value) -> Result<Value, Fault> {
        let folder = publish_folder(&input);
        let archive = archive_folders(&input);
        if !is_absolute(&folder)
            || archive.is_empty()
            || !archive.iter().all(|path| path.as_str().is_some_and(is_absolute))
        {
            return Err(fault(BAD_INPUT));
        }
        settings::save(&self.file, &input)?;
        let changed = folder != publish_folder(&self.settings.borrow());
        if changed {
            self.log.replace(Reviews::new(&self.home, &folder, self.data.clone()));
            self.sync();
            self.data.follow(folder);
        }
        self.settings.replace(input.clone());
        self.configure().await?;
        Ok(input)
    }

    async fn run(self: Rc<Self>, op: &'static str, input: Value) -> Result<Value, Fault> {
        let log = self.log.borrow().clone();
        let settings = self.settings.borrow().clone();
        match op {
            "get_settings" => Ok(settings),
            "update_settings" => self.change_settings(input).await,
            "open_file" => open_file(&self.data.call(), &input, &publish_folder(&settings)).await,
            "list_bad_answers" => Ok(json!({ "entries": log.list().await? })),
            "list_candidates" => log.candidates(&input["question_id"]).await,
            "update_bad_answer" => log.resolve(&input["question_id"], &input["doc_id"]).await,
            "get_update" => Ok(self.update.current()),
            "stop_update" => self.update.stop()?.await,
            "update_database" => {
                if archive_folders(&settings).is_empty() || publish_folder(&settings).is_empty() {
                    return Err(fault(BAD_INPUT));
                }
                self.update.start(input["dry_run"] == true).await
            }
            "get_archive" => self.data.count().await,
            op => self.data.call()(op, input, None, None).await,
        }
    }

    pub fn handle(self: &Rc<Self>, op: &'static str, input: Value) -> Reply {
        self.clone().run(op, input).boxed_local()
    }
}

#[cfg(test)]
mod tests;
