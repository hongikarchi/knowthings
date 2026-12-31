use std::cell::Cell;

use tokio::sync::oneshot;

use super::*;
use crate::shared::fault::CORE_FAILED;
use crate::shared::trial::{Asked, core, folder, tick};
use crate::shared::work::run;

fn start(home: &str, call: &Call, search: Call) -> Rc<Keeper> {
    Keeper::new(home, home, call.clone(), search, Box::new(|| Ok(u64::MAX))).unwrap()
}

#[test]
fn a_restart_configures_the_core_and_a_live_update_is_independent_of_the_request_that_began_it() {
    run(async {
        let (_home, home) = folder();
        let office = files::join(&home, "office");
        let settings =
            json!({ "archive_folders": [files::join(&home, "archive")], "publish_folder": office, "spreadsheet": "" });
        let preview =
            json!({ "dry_run": true, "added": ["a.txt"], "changed": [], "moved": [], "removed": [], "minutes": 1 });
        let mut plan = preview.clone();
        plan["dry_run"] = false.into();

        type Job = (Asked, oneshot::Sender<Result<Value, Fault>>);
        let job = Rc::new(RefCell::new(None::<Job>));
        let snapshot = Rc::new(RefCell::new(Value::Null));
        let (jobs, last, expected, looked) = (job.clone(), snapshot.clone(), settings.clone(), preview.clone());
        let call = core(move |asked: Asked| {
            let (jobs, last, expected, looked) = (jobs.clone(), last.clone(), expected.clone(), looked.clone());
            async move {
                match &*asked.op {
                    "configure" => assert_eq!(asked.input, expected),
                    "update_database" if asked.input["dry_run"] == true => return Ok(looked),
                    "update_database" => {
                        let (sender, end) = oneshot::channel();
                        jobs.replace(Some((asked, sender)));
                        return end.await.unwrap();
                    }
                    op => {
                        assert_eq!(op, "stop");
                        let (running, end) = jobs.take().unwrap();
                        assert_eq!(asked.input["target_id"].as_str(), running.id.as_deref());
                        let mut stopped = last.borrow().clone();
                        stopped["state"] = "stopped".into();
                        stopped["seconds_left"] = 0.into();
                        end.send(Ok(stopped)).unwrap();
                    }
                }
                Ok(json!({}))
            }
        });
        let published = Rc::new(RefCell::new(Vec::new()));
        let folders = published.clone();
        let search = core(move |asked: Asked| {
            assert_eq!(asked.op, "copy_database");
            folders.borrow_mut().push(asked.input["folder"].clone());
            async { Ok(json!({})) }
        });
        let none = || core(|_| async { Ok(json!({})) });
        let keeper = start(&home, &call, search);
        // Goes on whether or not somebody waits, as a request does.
        let ask = |op: &'static str, input: Value| begin(keeper.handle(op, input));
        let state = async || ask("get_update", json!({})).await.unwrap();
        let say = |value: &Value| job.borrow().as_ref().unwrap().0.say(value.clone());
        assert_eq!(state().await["state"], "none");
        let mut relative = settings.clone();
        relative["publish_folder"] = "relative".into();
        assert!(ask("update_settings", relative).await.unwrap_err().is("bad_input"));
        ask("update_settings", settings.clone()).await.unwrap();
        start(&home, &call, none()).configure().await.unwrap();
        assert_eq!(ask("update_database", json!({ "dry_run": true })).await.unwrap(), preview);
        assert_eq!(state().await["state"], "none");
        let begun = ask("update_database", json!({}));
        tick().await;
        let mut running = state().await;
        assert_eq!(running["state"], "running");
        for (key, value) in [("step", json!("read")), ("files_to_do", json!(1)), ("seconds_left", json!(40))] {
            running[key] = value;
        }
        snapshot.replace(running.clone());
        let restarted = start(&home, &call, none());
        assert_eq!(restarted.handle("get_update", json!({})).await.unwrap()["state"], "stopped");
        say(&plan);
        assert_eq!(begun.await.unwrap(), plan);
        say(&running);
        assert_eq!(state().await, running);
        assert!(ask("update_database", json!({})).await.unwrap_err().is("update_running"));
        ask("stop_update", json!({})).await.unwrap();
        tick().await;
        assert_eq!(state().await["state"], "stopped");
        assert!(ask("stop_update", json!({})).await.unwrap_err().is("not_found"));
        let resumed = ask("update_database", json!({}));
        tick().await;
        say(&plan);
        resumed.await.unwrap();
        let done = json!({
            "state": "done", "step": "publish", "files_done": 1, "files_to_do": 1, "seconds_left": 0, "read": 1,
            "failed": [], "partial": ["a.txt"],
        });
        job.take().unwrap().1.send(Ok(done.clone())).unwrap();
        tick().await;
        assert_eq!(start(&home, &call, none()).handle("get_update", json!({})).await.unwrap(), done);
        // For the folder of the settings, and for the version that the update published.
        assert_eq!(published.take(), [office.as_str(), office.as_str()]);
        let failed = ask("update_database", json!({}));
        tick().await;
        job.take().unwrap().1.send(Err(fault(CORE_FAILED))).unwrap();
        assert_eq!(failed.await.unwrap_err().to_json(), fault(CORE_FAILED).to_json());
        assert_eq!(state().await["state"], "failed");
    });
}

#[test]
fn originals_are_opened_from_the_server_of_the_folder_in_the_settings() {
    run(async {
        let (_home, home) = folder();
        let none = core(|_| async { Ok(json!({})) });
        // Settings are read when the program starts.
        let open = async || {
            let document = core(|_| async { Ok(json!({ "path": "docs/setup.exe", "file_name": "setup.exe" })) });
            let keeper = start(&home, &none, document);
            keeper.handle("open_file", json!({ "doc_id": 1, "what": "file" })).await.unwrap_err()
        };
        assert!(open().await.is("no_server"));
        let settings =
            json!({ "archive_folders": [home], "publish_folder": r"\\example-host\updates\data", "spreadsheet": "" });
        settings::save(&files::join(&home, "settings.json"), &settings).unwrap();
        // The folder gave a server; only then does the kind of the file count.
        assert!(open().await.is("bad_input"));
    });
}

#[test]
fn resuming_counts_once_across_attempts_and_restarts_and_only_for_the_same_folders() {
    run(async {
        let (_home, home) = folder();
        let mut settings = json!({
            "archive_folders": [files::join(&home, "source")], "publish_folder": files::join(&home, "out"),
            "spreadsheet": "",
        });
        settings::save(&files::join(&home, "settings.json"), &settings).unwrap();
        let previous = json!({
            "state": "stopped", "step": "read", "files_done": 7, "files_to_do": 11, "read": 4, "partial": ["a.txt"],
            "failed": [{ "path": "b.txt", "why": "empty" }, { "path": "again.txt", "why": "error" }], "seconds_left": 0,
        });
        settings::save(&files::join(&home, "update.json"), &previous).unwrap();
        type Job = (Asked, oneshot::Sender<Result<Value, Fault>>);
        let job = Rc::new(Cell::new(None::<Job>));
        let jobs = job.clone();
        let call = core(move |asked: Asked| {
            let jobs = jobs.clone();
            async move {
                if asked.op != "update_database" || asked.input["dry_run"] == true {
                    return Ok(json!({}));
                }
                asked.say(json!({ "dry_run": false, "retry": ["again.txt"] }));
                let (sender, end) = oneshot::channel();
                jobs.set(Some((asked, sender)));
                end.await.unwrap()
            }
        });
        let keeper = start(&home, &call, call.clone());
        let current = async |keeper: &Rc<Keeper>| keeper.handle("get_update", json!({})).await.unwrap();
        let update = async |keeper: &Rc<Keeper>| {
            keeper.handle("update_database", json!({})).await.unwrap();
            job.take().unwrap()
        };
        keeper.handle("update_database", json!({ "dry_run": true })).await.unwrap();
        assert_eq!(current(&keeper).await, previous);
        let (running, end) = update(&keeper).await;
        assert_eq!(current(&keeper).await["files_done"], 7);
        let snapshot = json!({
            "state": "running", "step": "read", "files_done": 2, "files_to_do": 5, "read": 1, "partial": ["c.txt"],
            "failed": [{ "path": "d.txt", "why": "error" }], "seconds_left": 15,
        });
        running.say(snapshot.clone());
        running.say(snapshot);
        let mut total = json!({
            "state": "running", "step": "read", "files_done": 8, "files_to_do": 11, "read": 5,
            "partial": ["a.txt", "c.txt"],
            "failed": [{ "path": "b.txt", "why": "empty" }, { "path": "d.txt", "why": "error" }], "seconds_left": 15,
        });
        assert_eq!(current(&keeper).await, total);
        end.send(Err(fault(CORE_FAILED))).unwrap();
        tick().await;

        let keeper = start(&home, &call, call.clone());
        total["state"] = "failed".into();
        total["seconds_left"] = 0.into();
        total["error"] = fault(CORE_FAILED).to_json();
        assert_eq!(current(&keeper).await, total);
        let (_running, end) = update(&keeper).await;
        let done = json!({
            "state": "done", "step": "publish", "files_done": 3, "files_to_do": 3, "read": 3, "failed": [],
            "seconds_left": 0,
        });
        end.send(Ok(done)).unwrap();
        tick().await;
        let whole = json!({
            "state": "done", "step": "publish", "files_done": 11, "files_to_do": 11, "read": 8, "failed": total["failed"],
            "seconds_left": 0, "partial": ["a.txt", "c.txt"],
        });
        assert_eq!(current(&keeper).await, whole);
        assert!(crate::shared::contracts::schema("admin.openapi.json#/components/schemas/UpdateRun").fits(&whole));
        let (_running, end) = update(&keeper).await;
        assert_eq!(current(&keeper).await["files_done"], 0);
        end.send(Ok(previous.clone())).unwrap();
        tick().await;
        assert_eq!(current(&keeper).await, previous);
        settings["archive_folders"] = json!([files::join(&home, "other")]);
        keeper.handle("update_settings", settings).await.unwrap();
        assert_eq!(current(&start(&home, &call, call.clone())).await["state"], "none");
    });
}
