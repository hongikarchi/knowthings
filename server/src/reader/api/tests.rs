use std::fs;

use tokio::sync::oneshot;
use tokio::task::yield_now;
use tokio::time::{Instant, sleep};

use super::*;
use crate::shared::fault::NO_SERVER;
use crate::shared::trial::{Asked, core, folder, tick};
use crate::shared::work::{begin, run};
use crate::shared::{contracts, json};

/// A reader, and the short way to its operations.
struct Trial(Rc<Reader>);

impl Trial {
    fn start(home: &str, call: Call) -> Self {
        Trial(Reader::new(home, call).unwrap())
    }

    /// Goes on whether or not somebody waits, as a request does.
    fn follow(&self, op: &'static str, input: Value, progress: impl Fn(Value) + 'static) -> Shared<Value> {
        begin(self.0.handler()(op, input, Rc::new(progress)))
    }

    async fn ask(&self, op: &'static str, input: Value) -> Result<Value, Fault> {
        self.follow(op, input, |_| {}).await
    }

    async fn set(&self, person: &str, folder: &str) {
        self.ask("update_settings", json!({ "person": person, "database_folder": folder })).await.unwrap();
    }

    async fn sync(&self) {
        self.0.report.sync().await.unwrap();
    }

    async fn questions(&self, filter: Value) -> Vec<Value> {
        self.ask("list_questions", filter).await.unwrap()["entries"].as_array().unwrap().clone()
    }
}

/// An answer of the core to a `create_answer`.
fn answer(asked: &Asked, more: Value) -> Value {
    let id = &asked.input["question_id"];
    let conversation = asked.input["request"].get("conversation_id").unwrap_or(id);
    let mut answer = json!({
        "question_id": id, "conversation_id": conversation, "read_up_to": "2026-01-01", "database_version": "v1",
        "status": "no_match", "sentences": [], "sources": [], "found": [], "ai_program": null, "can_widen": false,
    });
    answer.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    answer
}

/// How many earlier turns the core was given, if any.
fn turns(asked: &Asked) -> Option<usize> {
    asked.input["history"].as_array().map(Vec::len)
}

fn publish(folder: &str, text: &str) {
    fs::create_dir_all(folder).unwrap();
    fs::write(files::join(folder, contracts::parts_pointer()), text).unwrap();
}

fn names(folder: &str) -> Vec<String> {
    fs::read_dir(folder).unwrap().map(|file| file.unwrap().file_name().into_string().unwrap()).collect()
}

#[test]
fn turns_and_one_rating_are_kept_the_dialogue_is_restored_and_offline_lines_are_sent_once() {
    run(async {
        let (_home, home) = folder();
        let office = files::join(&home, "office");
        publish(&office, "{}");
        let sent = Rc::new(Cell::new(None));
        let seen = sent.clone();
        let call = core(move |asked: Asked| {
            assert_eq!(asked.op, "create_answer");
            let seen = seen.clone();
            async move {
                if asked.input["request"]["question"] == "stop" {
                    return Err(fault(("stopped", "")));
                }
                seen.set(turns(&asked));
                if asked.input.get("history").is_some() {
                    asked.say(json!({ "step": "search", "standalone": "숲은 어디인가요?" }));
                }
                Ok(answer(&asked, json!({})))
            }
        });
        let reader = Trial::start(&home, call.clone());
        let person = "견본";
        reader.set(person, &office).await;
        let ask = async |reader: &Trial, question: &str, conversation: Option<&Value>| {
            let mut input = json!({ "question": question, "request_id": "r" });
            if let Some(id) = conversation {
                input["conversation_id"] = id.clone();
            }
            reader.ask("create_answer", input).await
        };
        let first = ask(&reader, "숲은?", None).await.unwrap()["question_id"].take();
        assert!(ask(&reader, "stop", None).await.unwrap_err().is("stopped"));
        reader.set("다른 사람", &office).await;
        let rate =
            |rating: &str| reader.follow("update_answer", json!({ "question_id": first, "rating": rating }), |_| {});
        assert!(rate("bad").await.unwrap_err().is("not_the_asker"));
        assert!(ask(&reader, "어디?", Some(&first)).await.unwrap_err().is("not_found"));
        reader.set(person, &office).await;
        // Windows cannot rename the share while a line is on its way there.
        reader.sync().await;
        let away = format!("{office}-offline");
        fs::rename(&office, &away).unwrap();
        let (one, other) = tokio::join!(rate("good"), rate("good"));
        assert!(one.is_ok() && other.unwrap_err().is("already_rated"));
        reader.sync().await;

        let reader = Trial::start(&home, call);
        ask(&reader, "어디?", Some(&first)).await.unwrap();
        assert_eq!(sent.get(), Some(1));
        let whole = reader.ask("get_conversation", json!({ "conversation_id": first })).await.unwrap();
        let entries = whole["entries"].as_array().unwrap();
        assert_eq!((&entries[0]["rating"], &entries[1]["rating"], entries.len()), (&"good".into(), &Value::Null, 2));
        assert_eq!(entries[1]["standalone"], "숲은 어디인가요?");
        assert!(contracts::schema("reader.openapi.json#/components/schemas/GetConversationOutput").fits(&whole));
        assert_eq!(reader.questions(json!({ "person": person, "text": "숲", "rating": "good" })).await.len(), 1);
        reader.sync().await;
        fs::rename(&away, &office).unwrap();
        ask(&reader, "셋째", Some(&first)).await.unwrap();
        let listed = reader.ask("list_conversations", json!({})).await.unwrap();
        assert_eq!(
            (&listed["conversations"][0]["count"], &listed["conversations"][0]["title"]),
            (&3.into(), &"숲은?".into())
        );

        let questions = files::join(&office, "questions");
        let file = files::join(&questions, &names(&questions)[0]);
        let lines = fs::read_to_string(&file).unwrap();
        let lines: Vec<Value> = lines.trim().split('\n').map(|line| json::parse(line).unwrap()).collect();
        assert_eq!(lines.len(), 4);
        assert!(lines.iter().all(|line| contracts::question_log().fits(line)));
        // Whoever reads the log finds who asked, where and when at the end of a line.
        let keys: Vec<_> = lines[0].as_object().unwrap().keys().map(String::as_str).collect();
        assert_eq!(keys[keys.len() - 5..], ["kind", "question", "person", "pc", "at"]);
        let resolved = |doc_id: u32| {
            let at = crate::shared::daily::now();
            json!({ "kind": "resolution", "pc": "desk", "question_id": first, "person": "담당자", "at": at, "doc_id": doc_id })
        };
        fs::write(files::join(&questions, "2026-01-01_desk.jsonl"), format!("{}\n{}\n", resolved(1), resolved(2)))
            .unwrap();
        assert_eq!(reader.questions(json!({ "question_id": first })).await[0]["resolution"]["doc_id"], 2);
        reader.sync().await;
    });
}

#[test]
fn a_request_id_is_used_once_and_the_right_answer_is_stopped_without_an_entry() {
    run(async {
        let (_home, home) = folder();
        let running = Rc::new(RefCell::new(None::<(Option<String>, oneshot::Sender<()>)>));
        let known = running.clone();
        let call = core(move |asked: Asked| {
            let running = known.clone();
            async move {
                if asked.op == "create_answer" {
                    let (sender, stopped) = oneshot::channel();
                    running.replace(Some((asked.id, sender)));
                    stopped.await.unwrap();
                    return Err(fault(("stopped", "")));
                }
                assert_eq!(asked.op, "stop");
                let (target, stop) = running.take().unwrap();
                assert_eq!(asked.input["target_id"].as_str(), target.as_deref());
                stop.send(()).unwrap();
                Ok(json!({}))
            }
        });
        let reader = Trial::start(&home, call);
        reader.set("예시", &home).await;
        let ask = || reader.follow("create_answer", json!({ "request_id": "r", "question": "언제?" }), |_| {});
        let answer = ask();
        tick().await;
        assert!(!reader.0.prepare_quit());
        assert!(ask().await.unwrap_err().is("request_running"));
        assert!(reader.ask("stop_answer", json!({ "request_id": "wrong" })).await.unwrap_err().is("not_found"));
        reader.ask("stop_answer", json!({ "request_id": "r" })).await.unwrap();
        assert!(answer.await.unwrap_err().is("stopped"));
        assert_eq!(
            reader.ask("list_questions", json!({})).await.unwrap(),
            json!({ "entries": [], "next_cursor": null })
        );
        assert!(reader.0.prepare_quit());
        assert!(ask().await.unwrap_err().is("request_running"));
    });
}

#[test]
fn the_program_quits_at_once_while_a_copy_runs_and_starts_none_after_it() {
    run(async {
        let (_home, home) = folder();
        let reader = Trial::start(&home, core(|_| async { panic!("nothing is published") }));
        reader.set("예시", &home).await;
        let copy = reader.follow("copy_database", json!({}), |_| {});
        yield_now().await;
        assert!(reader.0.database.busy());
        assert!(reader.0.prepare_quit());
        assert!(copy.await.unwrap_err().is("no_server"));
        reader.0.refresh();
        assert!(reader.0.prepare_quit());
        assert!(reader.ask("copy_database", json!({})).await.unwrap_err().is("request_running"));
        reader.sync().await;
        // Nothing failed, so there is nothing to tell.
        assert!(!files::exact(&files::join(&home, "diagnostics")).exists());
    });
}

#[test]
fn a_lost_connection_is_tried_again_after_one_two_and_four_minutes_and_a_bad_file_is_not() {
    run(async {
        let (_home, home) = folder();
        let damaged = Rc::new(Cell::new(false));
        let how = damaged.clone();
        let call = core(move |asked: Asked| {
            let damaged = how.get();
            async move {
                match &*asked.op {
                    "load_model" => Ok(json!({})),
                    "copy_database" if damaged => Err(fault(("core_failed", "원본과 다릅니다."))),
                    "copy_database" => Ok(json!({ "database": { "database_version": "v1" }, "received_bytes": 0 })),
                    op => panic!("{op}"),
                }
            }
        });
        let reader = Trial::start(&home, call);
        // Failed tries, as the diagnostics count them.
        let tries = async || reader.0.report.export().await.unwrap().matches(r#""kind":"error""#).count();
        reader.set("예시", &home).await;
        assert!(reader.ask("copy_database", json!({})).await.unwrap_err().is("no_server"));
        // The clock now goes on by itself whenever everything waits.
        tokio::time::pause();
        let start = Instant::now();
        let minutes = async |failed: usize| {
            while tries().await < failed {
                sleep(Duration::from_secs(1)).await;
            }
            start.elapsed().as_secs_f64() / 60.0
        };
        assert!((1.0..1.1).contains(&minutes(2).await));
        assert!((3.0..3.1).contains(&minutes(3).await));
        // The model is on this PC already.
        fs::create_dir(files::join(&home, "model")).unwrap();
        fs::write(files::join(&home, "model/m.onnx"), "model").unwrap();
        let sha256 = "0".repeat(64);
        let pointer =
            json!({ "version": "v1", "sha256": sha256, "model": { "name": "m.onnx", "size": 5, "sha256": sha256 } });
        publish(&home, &pointer.to_string());
        while reader.ask("get_database", json!({})).await.unwrap()["database_version"] != "v1" {
            sleep(Duration::from_secs(1)).await;
        }
        assert!((7.0..7.1).contains(&(start.elapsed().as_secs_f64() / 60.0)));
        tick().await;
        damaged.set(true);
        let failed = reader.ask("copy_database", json!({})).await.unwrap_err();
        assert!(failed.is("core_failed") && failed.message.contains("원본"));
        sleep(LONGEST_WAIT).await;
        assert_eq!(tries().await, 4);
        reader.sync().await;
    });
}

#[test]
fn only_the_conversation_the_ai_still_remembers_goes_on_without_its_history() {
    run(async {
        let (_home, home) = folder();
        let sent = Rc::new(Cell::new(None));
        // Who saves the settings while the answer is written.
        let during = Rc::new(Cell::new(None::<&str>));
        let this = Rc::new(RefCell::new(None::<Rc<Reader>>));
        let (seen, saves, own, place) = (sent.clone(), during.clone(), this.clone(), home.clone());
        let call = core(move |asked: Asked| {
            seen.set(turns(&asked));
            let (person, reader, place) = (saves.get(), own.borrow().clone(), place.clone());
            async move {
                if let (Some(person), Some(reader)) = (person, reader) {
                    Trial(reader).set(person, &place).await;
                }
                if asked.input["request"]["question"] == "fail" {
                    return Err(fault(("core_failed", "")));
                }
                Ok(answer(&asked, json!({ "status": "not_in_passages", "ai_program": "claude", "can_widen": true })))
            }
        });
        let reader = Trial::start(&home, call);
        this.replace(Some(reader.0.clone()));
        let ask = async |id: Option<&Value>, question: &str, widen: bool| {
            let mut input = json!({ "request_id": "r", "question": question });
            if let Some(id) = id {
                input["conversation_id"] = id.clone();
                if widen {
                    input["widen"] = id.clone();
                }
            }
            reader.ask("create_answer", input).await
        };
        // The number of earlier turns sent along, none when the AI still has them.
        let next = async |id: &Value| {
            ask(Some(id), "언제?", false).await.unwrap();
            sent.get()
        };
        reader.set("견본", &home).await;
        let first = ask(None, "언제?", false).await.unwrap()["question_id"].take();
        assert_eq!(next(&first).await, None);
        assert_eq!(next(&first).await, None);
        ask(Some(&first), "언제?", true).await.unwrap();
        assert_eq!(sent.get(), Some(3));
        assert_eq!(next(&first).await, None);
        // Only the same question is asked again of more documents.
        assert!(ask(Some(&first), "어디?", true).await.unwrap_err().is("bad_input"));

        reader.ask("get_conversation", json!({ "conversation_id": first })).await.unwrap();
        assert_eq!(next(&first).await, Some(5));
        reader.set("견본", &home).await;
        assert_eq!(next(&first).await, Some(6));
        reader.0.answers.forget();
        assert_eq!(next(&first).await, Some(7));
        assert!(ask(Some(&first), "fail", false).await.unwrap_err().is("core_failed"));
        assert_eq!(next(&first).await, Some(8));

        let second = ask(None, "언제?", false).await.unwrap()["question_id"].take();
        assert_eq!(next(&first).await, Some(9));
        assert_eq!(next(&second).await, Some(1));

        during.set(Some("견본"));
        ask(Some(&first), "언제?", false).await.unwrap();
        during.set(None);
        assert_eq!(next(&first).await, None);
        during.set(Some("다른 사람"));
        ask(Some(&first), "언제?", false).await.unwrap();
        during.set(None);
        assert!(ask(Some(&first), "언제?", false).await.unwrap_err().is("not_found"));
        reader.set("견본", &home).await;
        assert_eq!(next(&first).await, Some(13));
        reader.sync().await;
        this.take();
    });
}

/// How the core ends after its first answer: with a second one of this status, or with an error.
type Second = Result<Option<&'static str>, &'static str>;

#[test]
fn an_answer_by_words_alone_is_out_and_in_the_log_until_the_next_one_takes_its_place() {
    run(async {
        let (_home, home) = folder();
        let sent = Rc::new(Cell::new(None));
        let first = Rc::new(RefCell::new(json!({})));
        let second = Rc::new(RefCell::new(None::<oneshot::Receiver<Second>>));
        let (seen, how, ends) = (sent.clone(), first.clone(), second.clone());
        let call = core(move |asked: Asked| {
            seen.set(turns(&asked));
            let (first, second) = (how.borrow().clone(), ends.take());
            async move {
                let whole = |text: &str| {
                    let said = json!([{ "text": text, "checked": true, "citations": [] }]);
                    answer(&asked, json!({ "status": "answered", "sentences": said, "ai_program": "claude" }))
                };
                if asked.input["request"]["question"] != "낱말" {
                    return Ok(whole("답"));
                }
                let mut draft = whole("첫 답");
                draft.as_object_mut().unwrap().extend(first.as_object().unwrap().clone());
                asked.say(json!({ "draft": draft }));
                match second.unwrap().await.unwrap() {
                    Err(code) => Err(Fault { code: Some(code.into()), ..Fault::unknown("") }),
                    Ok(None) => Ok(whole("새 답")),
                    Ok(Some(status)) => Ok(answer(&asked, json!({ "status": status }))),
                }
            }
        });
        let reader = Trial::start(&home, call);
        reader.set("견본", &home).await;
        // Ends with the first answer. The second one follows when it is told how.
        let ask = async |id: &'static str, conversation: Option<&Value>| {
            let mut input = json!({ "request_id": id, "question": "낱말" });
            if let Some(id) = conversation {
                input["conversation_id"] = id.clone();
            }
            let (end, ends) = oneshot::channel::<Second>();
            second.replace(Some(ends));
            let (sender, draft) = oneshot::channel();
            let sender = Cell::new(Some(sender));
            let last = reader.follow("create_answer", input, move |mut step| {
                sender.take().unwrap().send(step["draft"].take()).unwrap();
            });
            (draft.await.unwrap(), end, last)
        };
        let follow = async |id: &Value| {
            let input = json!({ "request_id": "f", "question": "그다음은?", "conversation_id": id });
            reader.ask("create_answer", input).await.unwrap();
            sent.get()
        };
        let logged = async || {
            let entries = reader.questions(json!({})).await;
            let said = entries.iter().map(|entry| [entry["question"].clone(), entry["sentences"][0]["text"].clone()]);
            said.map(|said| said.map(|text| text.as_str().unwrap().to_owned())).collect::<Vec<_>>()
        };

        let (draft, end, last) = ask("a", None).await;
        let id = draft["conversation_id"].clone();
        assert_eq!(logged().await, [["낱말", "첫 답"]]);
        // The AI wrote the first answer in this conversation, and a question after it goes on from there.
        assert_eq!(follow(&id).await, None);
        end.send(Ok(None)).unwrap();
        assert_eq!(last.await.unwrap()["sentences"][0]["text"], "새 답");
        // The question keeps its place before the one that followed.
        assert_eq!(logged().await, [["그다음은?", "답"], ["낱말", "새 답"]]);
        assert_eq!(follow(&id).await, None);

        // The conversation does not know the second answer, so the next question brings it along.
        let (_, end, last) = ask("b", Some(&id)).await;
        end.send(Ok(None)).unwrap();
        last.await.unwrap();
        assert_eq!(follow(&id).await, Some(4));

        // When no second answer comes, or the AI could not write it, the first one stays.
        for code in ["no_server", "ai_failed", "ai_late"] {
            let (_, end, last) = ask(code, Some(&id)).await;
            end.send(if code == "no_server" { Err(code) } else { Ok(Some(code)) }).unwrap();
            assert!(last.await.unwrap_err().is(code));
            assert_eq!(logged().await[0], ["낱말", "첫 답"]);
            assert_eq!(follow(&id).await, None);
        }

        // So does a first answer that ended early. The next question brings what it said.
        first.replace(json!({ "status": "ai_late", "ai_program": null }));
        let (_, end, last) = ask("cut", Some(&id)).await;
        end.send(Ok(Some("ai_failed"))).unwrap();
        assert!(last.await.unwrap_err().is("ai_failed"));
        assert_eq!(logged().await[0], ["낱말", "첫 답"]);
        assert!(follow(&id).await.unwrap() > 0);
        first.replace(json!({}));

        // Waiting for a second answer does not keep the program open.
        let (_, end, last) = ask("d", Some(&id)).await;
        assert!(reader.0.prepare_quit());
        end.send(Ok(None)).unwrap();
        last.await.unwrap();
        let lines = reader.0.report.export().await.unwrap();
        let events: Vec<Value> =
            lines.trim().split('\n').map(|line| json::parse(line).unwrap()["event"].take()).collect();
        assert_eq!(events.iter().filter(|event| event["words_only"] == true).count(), 7);
        let failed = events.iter().filter(|event| event["kind"] == "question" && event["outcome"] != "answer");
        let outcomes: Vec<_> = failed.map(|event| &event["outcome"]).collect();
        assert_eq!(outcomes, ["error", "error", "timeout", "timeout", "error"]);
        reader.sync().await;
    });
}

#[test]
fn copies_and_both_logs_follow_the_address_that_works() {
    run(async {
        let (_home, home) = folder();
        let (a, b) = (files::join(&home, "one"), files::join(&home, "two"));
        fs::create_dir(files::join(&home, "model")).unwrap();
        fs::write(files::join(&home, "model/m.onnx"), "model").unwrap();
        let put = |folder: &str, version: &str| {
            let sha256 = "0".repeat(64);
            let model = json!({ "name": "m.onnx", "size": 5, "sha256": sha256 });
            publish(folder, &json!({ "version": version, "sha256": sha256, "model": model }).to_string());
        };
        let call = core(|asked: Asked| async move {
            match &*asked.op {
                "load_model" => Ok(json!({})),
                "copy_database" => {
                    let pointer = files::join(asked.input["folder"].as_str().unwrap(), contracts::parts_pointer());
                    let version = json::parse(&fs::read_to_string(pointer).unwrap()).unwrap()["version"].take();
                    Ok(json!({ "database": { "database_version": version }, "received_bytes": 1 }))
                }
                _ => Ok(answer(&asked, json!({}))),
            }
        });
        let reader = Trial::start(&home, call);
        let ask =
            async |id: &str| reader.ask("create_answer", json!({ "request_id": id, "question": "예시 질문" })).await;
        reader.set("예시", &format!("{a};{b}")).await;
        put(&b, "v1");
        reader.ask("copy_database", json!({})).await.unwrap();
        reader.sync().await;
        assert_eq!(names(&files::join(&b, "diagnostics")).len(), 1);
        fs::remove_file(files::join(&b, contracts::parts_pointer())).unwrap();
        let lost = reader.ask("copy_database", json!({})).await.unwrap_err();
        assert_eq!(lost.to_json(), fault(NO_SERVER).to_json());
        ask("a").await.unwrap();
        reader.sync().await;
        put(&a, "v2");
        reader.ask("copy_database", json!({})).await.unwrap();
        ask("b").await.unwrap();
        reader.sync().await;
        assert_eq!(names(&files::join(&a, "diagnostics")).len(), 1);
        assert_eq!(names(&files::join(&a, "questions")).len(), 1);
        assert_eq!(reader.ask("get_database", json!({})).await.unwrap()["database_version"], "v2");
    });
}
