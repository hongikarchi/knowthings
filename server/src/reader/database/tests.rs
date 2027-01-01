use std::collections::HashMap;
use std::process::Stdio;

use sha2::Digest;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use super::*;
use crate::shared::trial::{Asked, core, folder, serve, tick};
use crate::shared::work::run;

fn version(name: &str) -> Value {
    let time = "2026-02-01T12:00:00Z";
    json!({ "database_version": name, "built_at": time, "read_up_to": "2026-02-01", "copying": null, "progress": null })
}

/// A version whose rest is still on its way.
fn part(name: &str) -> Value {
    let mut part = version(name);
    part["partial"] = true.into();
    part["copying"] = name.into();
    part["progress"] = json!({ "what": "documents", "percent": 9 });
    part
}

fn full() -> Fault {
    fault(("no_space", "1GB"))
}

fn place(folder: &str) -> Locate {
    let folder = folder.to_owned();
    Rc::new(move || {
        let folder = folder.clone();
        async { folder }.boxed_local()
    })
}

fn start(home: &str, call: Call, address: &str) -> Rc<Database> {
    Database::new(home, call, address, Diagnostics::new(home, place("")))
}

/// Publishes a version with a model, and gives the packed model.
fn publish(office: &str, name: &str, model: &str) -> (String, Vec<u8>) {
    let packed = zstd::encode_all(model.as_bytes(), 3).unwrap();
    let sha256: String = sha2::Sha256::digest(&packed).iter().map(|byte| format!("{byte:02x}")).collect();
    let file = json!({ "name": format!("{model}.onnx.zst"), "size": packed.len(), "sha256": sha256 });
    let pointer = json!({ "version": name, "sha256": "0".repeat(64), "model": file });
    fs::write(files::join(office, contracts::parts_pointer()), pointer.to_string()).unwrap();
    (format!("{model}.onnx.zst"), packed)
}

#[test]
fn data_and_model_arrive_side_by_side_and_the_first_part_is_enough_to_go_on() {
    run(async {
        let (_home, home) = folder();
        let office = files::join(&home, "office");
        fs::create_dir(&office).unwrap();
        // The models a server gives, by name.
        let models = Rc::new(RefCell::new(HashMap::new()));
        let known = models.clone();
        let (port, _serving) = serve(move |head, mut stream| {
            let name = head.split(' ').nth(1).unwrap().trim_start_matches('/');
            let model: Option<Vec<u8>> = known.borrow().get(name).cloned();
            async move {
                let status = if model.is_some() { "200 OK" } else { "404 Not Found" };
                let model = model.unwrap_or_default();
                let head = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", model.len());
                stream.write_all(&[head.as_bytes(), &model].concat()).await.unwrap();
            }
        });
        let address = format!("http://127.0.0.1:{port}/");

        /// What the core does with a copy.
        enum Copy {
            FirstPart(oneshot::Receiver<()>),
            Whole(&'static str),
            Full,
        }
        let copy = Rc::new(RefCell::new(None));
        let held = Rc::new(RefCell::new(None::<&str>));
        let calls = Rc::new(RefCell::new(Vec::new()));
        let call = {
            let (copy, held, calls) = (copy.clone(), held.clone(), calls.clone());
            let (parts, folder) = (files::join(&home, "parts"), office.clone());
            core(move |asked: Asked| {
                let is_model = asked.op == "load_model";
                calls.borrow_mut().push(if is_model {
                    asked.input["model"].as_str().unwrap().into()
                } else {
                    asked.op.clone()
                });
                let (copy, held, parts, folder) = (copy.clone(), held.clone(), parts.clone(), folder.clone());
                async move {
                    if asked.op == "open_database" {
                        assert_eq!(asked.input["home"], *parts);
                        return Ok(held.borrow().map_or_else(empty, version));
                    }
                    if is_model {
                        return Ok(json!({}));
                    }
                    assert_eq!(asked.input["folder"], *folder);
                    let how = copy.borrow_mut().take();
                    match how.unwrap() {
                        Copy::FirstPart(finish) => {
                            asked.say(part("v1"));
                            finish.await.unwrap();
                            held.replace(Some("v1"));
                            Ok(json!({ "database": version("v1"), "received_bytes": 5 }))
                        }
                        Copy::Whole(name) => Ok(json!({ "database": version(name), "received_bytes": 0 })),
                        Copy::Full => Err(full()),
                    }
                }
            })
        };
        let db = start(&home, call.clone(), &address);
        db.restore().await.unwrap();
        fs::create_dir(files::join(&home, "copies")).unwrap();
        let first_model = publish(&office, "v1", "m1");

        // The first part is here: the request ends, the copy goes on, and the old data makes room.
        let (finish, finished) = oneshot::channel();
        copy.replace(Some(Copy::FirstPart(finished)));
        let seen = Rc::new(RefCell::new(Vec::new()));
        let heard = seen.clone();
        let notify: Progress = Rc::new(move |progress| heard.borrow_mut().push(progress["what"].clone()));
        let (arrived, all) = db.update(place(&office), Some(notify));
        let (_, same) = db.update(place(&office), None);
        assert!(all.ptr_eq(&same));
        let state = arrived.await.unwrap();
        assert_eq!((&state["database_version"], &state["partial"]), (&"v1".into(), &true.into()));
        assert!(db.busy() && seen.borrow().contains(&"documents".into()));
        finish.send(()).unwrap();
        // The model could not be downloaded. That is said, and the data stays.
        assert_eq!(all.await.unwrap_err().message, NO_MODEL.1);
        assert!(!db.busy());
        let state = db.state();
        assert_eq!((&state["problem"]["code"], &state["copying"]), (&"no_server".into(), &Value::Null));
        assert!(!files::exact(&db.old).exists());
        // Data that was all there is told before it.
        copy.replace(Some(Copy::Whole("v1")));
        let (arrived, all) = db.update(place(&office), None);
        assert!(arrived.await.unwrap().get("problem").is_none());
        assert!(all.await.is_err() && db.state().get("problem").is_some());

        models.borrow_mut().extend([first_model]);
        copy.replace(Some(Copy::Whole("v1")));
        db.update(place(&office), None).1.await.unwrap();
        assert_eq!(calls.borrow().last().unwrap(), "m1.onnx");
        assert!(db.state().get("problem").is_none());

        // Another model takes the place of the one before.
        models.borrow_mut().extend([publish(&office, "v2", "m2")]);
        copy.replace(Some(Copy::Whole("v2")));
        db.update(place(&office), None).1.await.unwrap();
        assert_eq!(db.state()["database_version"], "v2");
        assert_eq!(db.models().unwrap(), ["m2.onnx"]);

        // A full disk is said with what is missing, and what is there stays in use.
        copy.replace(Some(Copy::Full));
        let (arrived, all) = db.update(place(&office), None);
        assert!(arrived.await.unwrap_err().is("no_space") && all.await.unwrap_err().is("no_space"));
        assert_eq!((&db.state()["database_version"], &db.state()["problem"]), (&"v2".into(), &full().to_json()));
        assert!(db.update(place(""), None).0.await.unwrap_err().is("no_server"));

        held.replace(Some("v2"));
        calls.borrow_mut().clear();
        let again = start(&home, call, &address);
        again.restore().await.unwrap();
        assert_eq!(calls.take(), ["open_database", "m2.onnx"]);
        assert_eq!(again.state()["database_version"], "v2");
    });
}

#[test]
fn data_and_model_open_side_by_side_and_which_data_it_is_comes_first() {
    run(async {
        let (_home, home) = folder();
        fs::create_dir(files::join(&home, "model")).unwrap();
        fs::write(files::join(&home, "model/m1.onnx"), "").unwrap();
        let waiting = Rc::new(RefCell::new(Vec::new()));
        let asked = waiting.clone();
        let call = core(move |one: Asked| {
            let (sender, finish) = oneshot::channel::<()>();
            asked.borrow_mut().push(sender);
            async move {
                if one.op == "open_database" {
                    one.say(version("v1"));
                }
                finish.await.unwrap();
                Ok(version("v1"))
            }
        });
        let db = start(&home, call, "");
        let opened = db.restore();
        let located = Rc::new(Cell::new(false));
        let told = located.clone();
        let locate: Locate = Rc::new(move || {
            told.set(true);
            async { String::new() }.boxed_local()
        });
        let (_, all) = db.update(locate, None);
        db.known().await;
        assert_eq!(db.state()["database_version"], "v1");
        while waiting.borrow().len() < 2 {
            tick().await;
        }
        assert!(!located.get());
        waiting.take().into_iter().for_each(|finish| finish.send(()).unwrap());
        opened.await.unwrap();
        assert!(all.await.unwrap_err().is("no_server"));
        assert!(located.get());
    });
}

#[test]
fn old_data_makes_room_when_the_disk_is_too_small_for_both() {
    run(async {
        let (_home, home) = folder();
        let old = files::join(&home, "copies");
        fs::create_dir(&old).unwrap();
        fs::write(files::join(&home, contracts::parts_pointer()), "{}").unwrap();
        let tries = Rc::new(Cell::new(0));
        let counted = tries.clone();
        let call = core(move |asked: Asked| {
            assert_eq!(asked.op, "copy_database");
            counted.set(counted.get() + 1);
            let first = counted.get() == 1;
            assert!(first || !files::exact(&old).exists());
            async move {
                asked.say(part("v1"));
                if first { Err(full()) } else { Ok(json!({ "database": version("v1"), "received_bytes": 1 })) }
            }
        });
        let db = start(&home, call, "");
        // The pointer above names no model, which ends the rest.
        assert!(db.update(place(&home), None).1.await.unwrap_err().is("core_failed"));
        assert_eq!(tries.get(), 2);
        assert_eq!(db.state()["database_version"], "v1");
    });
}

#[test]
fn old_data_in_use_by_another_program_stays_until_a_later_update() {
    run(async {
        let (_home, home) = folder();
        let old = files::join(&home, "copies");
        fs::create_dir(&old).unwrap();
        fs::write(files::join(&home, contracts::parts_pointer()), "{}").unwrap();
        // Windows does not remove the folder that a program works in.
        let mut other = crate::shared::process::command("powershell.exe");
        other.args(["-NoProfile", "-Command", "[Console]::WriteLine(); [Console]::In.ReadToEnd()"]).current_dir(&old);
        let mut other = other.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        other.stdout.as_mut().unwrap().read_u8().await.unwrap();

        let is_full = Rc::new(Cell::new(true));
        let how = is_full.clone();
        let call = core(move |asked: Asked| {
            let is_full = how.get();
            async move {
                if is_full {
                    asked.say(part("v1"));
                    return Err(full());
                }
                Ok(json!({ "database": version("v1"), "received_bytes": 0 }))
            }
        });
        let db = start(&home, call, "");
        assert!(db.update(place(&home), None).1.await.unwrap_err().is("no_space"));
        assert!(files::exact(&old).exists());
        let told = db.report.export().await.unwrap();
        assert!(told.lines().next().unwrap().contains(r#""code":"EBUSY""#), "{told}");

        // Everything is on this PC, and nothing more is told of a copy.
        is_full.set(false);
        assert!(db.update(place(&home), None).1.await.unwrap_err().is("core_failed"));
        assert!(files::exact(&old).exists());
        drop(other.stdin.take());
        other.wait().await.unwrap();
        assert!(db.update(place(&home), None).1.await.unwrap_err().is("core_failed"));
        assert!(!files::exact(&old).exists());
    });
}

#[test]
fn a_model_that_has_to_come_twice_is_told_from_where_the_first_try_began() {
    run(async {
        let (_home, home) = folder();
        let (name, packed) = publish(&home, "v1", "m1");
        // Another file's start, which the server goes on from.
        fs::create_dir(files::join(&home, "model")).unwrap();
        fs::write(files::join(&home, &format!("model/{name}.part")), "else").unwrap();
        let seen = Rc::new(RefCell::new(Vec::new()));
        let (heard, model) = (seen.clone(), packed.clone());
        let (port, _serving) = serve(move |head, mut stream| {
            let goes_on = head.to_lowercase().contains("range: bytes=4-");
            let (status, from, first) = if goes_on { ("206 Partial Content", 4, 5) } else { ("200 OK", 0, 2) };
            let (heard, model) = (heard.clone(), model.clone());
            async move {
                let length = model.len() - from;
                let head = format!("HTTP/1.1 {status}\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n");
                let before = heard.borrow().len();
                stream.write_all(&[head.as_bytes(), &model[from..first]].concat()).await.unwrap();
                while heard.borrow().len() == before {
                    tick().await;
                }
                stream.write_all(&model[first..]).await.unwrap();
            }
        });
        let call = core(|asked: Asked| async move {
            let copied = json!({ "database": version("v1"), "received_bytes": 0 });
            Ok(if asked.op == "copy_database" { copied } else { json!({}) })
        });
        let db = start(&home, call, &format!("http://127.0.0.1:{port}"));
        let heard = seen.clone();
        let notify: Progress = Rc::new(move |progress| heard.borrow_mut().push(progress));
        db.update(place(&home), Some(notify)).1.await.unwrap();

        let percent = |held: usize| 100 * held / packed.len();
        let whole = json!({ "what": "search", "percent": 100, "minutes_left": 1 });
        let again = json!({ "what": "search", "percent": percent(2), "minutes_left": 1 });
        assert_eq!(seen.take(), [json!({ "what": "search", "percent": percent(5) }), whole.clone(), again, whole]);
        let told = db.report.export().await.unwrap();
        assert!(told.contains(&format!(r#""what":"search","bytes":{},"#, packed.len() - 5)), "{told}");
    });
}
