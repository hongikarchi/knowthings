//! What is published, received into a folder of this PC as an office PC does, and asked there.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use futures_util::FutureExt;
use serde_json::{Value, json};
use tokio::sync::oneshot;

use crate::shared::core::{Call, Progress};
use crate::shared::fault::Fault;
use crate::shared::files;
use crate::shared::work::{Shared, aside, begin, done};

pub struct Archive {
    /// Where the published parts are kept.
    parts: String,
    models: String,
    search: Call,
    last: RefCell<Shared<()>>,
    arrived: RefCell<Shared<()>>,
    model: RefCell<Option<Shared<()>>>,
}

fn report(error: &Fault) {
    if !error.is("no_database") {
        eprintln!("{}", error.message);
    }
}

impl Archive {
    pub fn new(home: &str, models: &str, search: Call) -> Rc<Self> {
        Rc::new(Archive {
            parts: files::join(home, "parts"),
            models: models.into(),
            search,
            last: done().into(),
            arrived: done().into(),
            model: RefCell::default(),
        })
    }

    /// Takes the version that a folder publishes. Until it can answer, questions wait.
    pub fn follow(&self, folder: String) {
        let (sender, version) = oneshot::channel::<()>();
        let sender = Rc::new(Cell::new(Some(sender)));
        let answers = sender.clone();
        // Nothing complete was here, so the version answers while it arrives.
        let progress: Progress = Rc::new(move |state| {
            if state["database_version"] == state["copying"] {
                answers.take();
            }
        });
        let (before, search) = (self.last.borrow().clone(), self.search.clone());
        let last = begin(async move {
            let _ = before.await;
            // Where the folder is out of reach, what is on this PC answers.
            if !folder.is_empty()
                && let Err(error) = search("copy_database", json!({ "folder": folder }), Some(progress), None).await
            {
                report(&error);
            }
            sender.take();
            Ok(())
        });
        drop(self.last.replace(last));
        let arrived = async {
            let _ = version.await;
            Ok(())
        };
        drop(self.arrived.replace(arrived.boxed_local().shared()));
    }

    /// Opens what is here, and then follows the folder.
    pub fn open(self: &Rc<Self>, folder: String) -> Shared<()> {
        self.model.take();
        let opened = (self.search)("open_database", json!({ "home": self.parts }), None, None);
        let archive = self.clone();
        begin(async move {
            // What cannot be opened is received again.
            if let Err(error) = opened.await {
                report(&error);
            }
            archive.follow(folder);
            Ok(())
        })
    }

    async fn arrived(&self) {
        let arrived = self.arrived.borrow().clone();
        let _ = arrived.await;
    }

    pub fn call(self: &Rc<Self>) -> Call {
        let archive = self.clone();
        Rc::new(move |op, input, _, _| {
            let (archive, op) = (archive.clone(), op.to_owned());
            async move {
                archive.arrived().await;
                (archive.search)(&op, input, None, None).await
            }
            .boxed_local()
        })
    }

    /// The files per project, also before the first publication.
    pub async fn count(self: &Rc<Self>) -> Result<Value, Fault> {
        let counted = self.call()("count_files", json!({}), None, None).await;
        match counted {
            Err(error) if error.is("no_database") => {
                Ok(json!({ "database_version": null, "built_at": null, "read_up_to": null, "projects": [] }))
            }
            counted => counted,
        }
    }

    /// The model that a version names lies unpacked beside its packed form.
    async fn load_model(&self) -> Result<(), Fault> {
        let models = self.models.clone();
        let name = aside(move || {
            for file in std::fs::read_dir(files::exact(&models))? {
                if let Some(name) = file?.file_name().to_string_lossy().strip_suffix(".zst")
                    && name.ends_with(".onnx")
                {
                    return Ok(name.to_owned());
                }
            }
            Err(Fault::unknown(format!("no packed model in {models}")))
        })
        .await?;
        let input = json!({ "model": name, "model_file": files::join(&self.models, &name) });
        (self.search)("load_model", input, None, None).await.map(drop)
    }

    pub async fn candidates(self: &Rc<Self>, question: &Value) -> Result<Value, Fault> {
        self.arrived().await;
        let archive = self.clone();
        let load = || {
            begin(async move {
                if let Err(error) = archive.load_model().await {
                    archive.model.take();
                    report(&error);
                }
                Ok(())
            })
        };
        let loaded = self.model.borrow_mut().get_or_insert_with(load).clone();
        let _ = loaded.await;
        (self.search)("search_documents", json!({ "question": question }), None, None).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shared::fault::{NO_SERVER, fault};
    use crate::shared::trial::{Asked, core, folder, tick};
    use crate::shared::work::run;

    type Calls = Rc<RefCell<Vec<(String, Value)>>>;

    fn count(asked: &Calls, op: &str) -> usize {
        asked.borrow().iter().filter(|(asked, _)| asked == op).count()
    }

    #[test]
    fn data_that_cannot_be_opened_is_received_again() {
        run(async {
            let asked = Calls::default();
            let all = asked.clone();
            let search = core(move |one: Asked| {
                all.borrow_mut().push((one.op.clone(), one.input));
                async move { if one.op == "open_database" { Err(fault(NO_SERVER)) } else { Ok(json!({})) } }
            });
            let data = Archive::new(r"C:\none", r"C:\none", search);
            data.open("office".into()).await.unwrap();
            data.count().await.unwrap();
            let asked: Vec<_> = asked.take().into_iter().map(|(op, _)| op).collect();
            assert_eq!(asked, ["open_database", "copy_database", "count_files"]);
        });
    }

    #[test]
    fn the_published_version_is_asked_as_soon_as_it_can_answer_and_the_model_is_loaded_once() {
        run(async {
            type Copy = (Asked, oneshot::Sender<Result<Value, Fault>>);
            let (_home, home) = folder();
            let asked = Calls::default();
            let copy = Rc::new(RefCell::new(None::<Copy>));
            let version = Rc::new(Cell::new(None::<&str>));
            let (all, copies, known) = (asked.clone(), copy.clone(), version.clone());
            let search = core(move |one: Asked| {
                all.borrow_mut().push((one.op.clone(), one.input.clone()));
                let (copies, known) = (copies.clone(), known.clone());
                async move {
                    if one.op == "copy_database" {
                        let (sender, end) = oneshot::channel();
                        copies.replace(Some((one, sender)));
                        return end.await.unwrap();
                    }
                    if one.op == "count_files" && known.get().is_none() {
                        return Err(fault(("no_database", "")));
                    }
                    Ok(json!({ "database_version": known.get() }))
                }
            });
            let data = Archive::new(&home, &home, search);
            let ask = || {
                let data = data.clone();
                begin(async move { data.count().await })
            };
            let seen = async |count: &Shared<Value>| {
                tick().await;
                count.clone().now_or_never().map(|counted| counted.unwrap()["database_version"].take())
            };
            let say = |version: &str, copying: &str| {
                let copy = copy.borrow();
                copy.as_ref().unwrap().0.say(json!({ "database_version": version, "copying": copying }));
            };
            let end = |result| copy.take().unwrap().1.send(result).unwrap();

            data.open(String::new()).await.unwrap();
            let nothing = json!({ "database_version": null, "built_at": null, "read_up_to": null, "projects": [] });
            assert_eq!(ask().await.unwrap(), nothing);

            // The first version answers while it arrives.
            data.follow("office".into());
            let first = ask();
            assert_eq!(seen(&first).await, None);
            version.set(Some("v1"));
            say("v1", "v1");
            assert_eq!(seen(&first).await, Some("v1".into()));

            // A later one is waited for, after the copy before it.
            data.follow("office".into());
            let second = ask();
            tick().await;
            assert_eq!(count(&asked, "copy_database"), 1);
            end(Ok(json!({})));
            tick().await;
            say("v1", "v2");
            assert_eq!(seen(&second).await, None);
            version.set(Some("v2"));
            end(Ok(json!({})));
            assert_eq!(seen(&second).await, Some("v2".into()));

            // Without the office's server, what is here answers.
            data.follow("office".into());
            tick().await;
            end(Err(fault(NO_SERVER)));
            assert_eq!(seen(&ask()).await, Some("v2".into()));

            // A model that is not there is looked for again.
            let question = json!("숲은 어디인가요?");
            data.candidates(&question).await.unwrap();
            assert_eq!(asked.borrow().last().unwrap(), &("search_documents".into(), json!({ "question": question })));
            std::fs::write(files::join(&home, "model-1.onnx.zst"), "").unwrap();
            data.candidates(&question).await.unwrap();
            data.candidates(&question).await.unwrap();
            let loaded = json!({ "model": "model-1.onnx", "model_file": files::join(&home, "model-1.onnx") });
            assert_eq!(count(&asked, "load_model"), 1);
            assert!(asked.borrow().contains(&("load_model".into(), loaded)));
        });
    }
}
