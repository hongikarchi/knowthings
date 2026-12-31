use std::cell::RefCell;
use std::collections::BTreeMap;
use std::rc::Rc;

use futures_util::FutureExt;
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::watch;

use crate::shared::fault::{CORE_FAILED, NOT_FOUND, fault};
use crate::shared::http::{Handler, Server};
use crate::shared::trial::{Answered, free_port, request};
use crate::shared::work::run;
use crate::shared::{contracts, json as text};

/// For each tool of the reader an input and the answer to it.
fn example(op: &str) -> (Value, Value) {
    let version = "v1";
    let day = "2026-01-01";
    let time = "2026-01-01T00:00:00Z";
    let file = json!({
        "file_id": 2, "project": null, "folder": "sample", "path": "sample/a.txt", "date": null, "date_precision": null,
    });
    let with = |more: Value| {
        let mut whole = file.clone();
        whole.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        whole
    };
    match op {
        "search_documents" => (
            json!({ "question": "숲은 어디인가요?" }),
            json!({
                "database_version": version, "read_up_to": day, "projects": [], "documents": [], "project_facts": [],
                "weak_match": true,
            }),
        ),
        "get_document" => (
            json!({ "doc_id": 1, "end_byte": 3 }),
            with(json!({
                "database_version": version, "doc_id": 1, "file_name": "a.txt", "part": null, "kind": "text", "pages": null,
                "char_count": 2, "byte_count": 6, "copies": [], "versions": [], "start_byte": 0, "end_byte": 3, "more": true,
                "text": "숲",
            })),
        ),
        "list_projects" => (json!({ "text": "숲" }), json!({ "projects": [] })),
        "get_project" => (
            json!({ "project_id": 3 }),
            json!({
                "project_id": 3, "folder_name": "sample", "name": "숲", "aliases": [], "start_month": null, "period": null,
                "use": null, "size": null, "client_kind": null, "cards": [], "files": { "files": 0, "read": 0, "not_read": {} },
            }),
        ),
        "get_file" => (
            json!({ "file_id": 2 }),
            with(json!({
                "name": "a.txt", "extension": "txt", "size_bytes": 6, "modified_at": time, "state": "read", "reason": null,
                "doc_ids": [1],
            })),
        ),
        "check_quote" => (
            json!({ "doc_id": 1, "quote": "숲" }),
            json!({ "database_version": version, "found": true, "matches": [{ "start_byte": 0, "byte_length": 3 }] }),
        ),
        "list_questions" => (json!({ "cursor": "q2" }), json!({ "entries": [], "next_cursor": null })),
        "get_database" => (
            json!({}),
            json!({ "database_version": version, "read_up_to": day, "built_at": time, "copying": null, "progress": null }),
        ),
        "list_project_files" => (json!({ "project_id": 3, "limit": 1 }), json!({ "files": [], "next_cursor": null })),
        "get_connection" => (json!({}), json!({ "ai_program": null, "file_server": false })),
        op => panic!("no example for {op}"),
    }
}

/// A program's server on a free port, asked in either form of the protocol.
struct Trial {
    port: u16,
    close: watch::Sender<bool>,
}

impl Trial {
    async fn start(contract: &str, handle: Handler) -> Self {
        let port = free_port();
        let server = Server::new(contract, format!("http://127.0.0.1:{port}"), ".".into(), "/index.html", handle, None);
        let (close, closed) = watch::channel(false);
        server.listen(closed).await.unwrap();
        Trial { port, close }
    }

    async fn send(&self, more: &str, message: &Value) -> Answered {
        let head = format!(
            "POST /mcp HTTP/1.1\nHost: 127.0.0.1:{}\nContent-Type: application/json\n\
             Accept: application/json, text/event-stream\n{more}",
            self.port
        );
        request(self.port, &head, &text::text(message)).await
    }

    async fn ask(&self, method: &str, mut params: Value, more: &str) -> (u16, Value) {
        let version = "2026-07-28";
        let name = params["name"].as_str().map_or(String::new(), |name| format!("Mcp-Name: {name}\n"));
        params["_meta"] = json!({
            "io.modelcontextprotocol/protocolVersion": version,
            "io.modelcontextprotocol/clientInfo": { "name": "test", "version": "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
        });
        let head = format!("MCP-Protocol-Version: {version}\nMcp-Method: {method}\n{name}{more}");
        let message = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
        let answered = self.send(&head, &message).await;
        (answered.status, text::parse(&answered.body).unwrap())
    }

    async fn call(&self, name: &str, input: Value) -> Value {
        self.ask("tools/call", json!({ "name": name, "arguments": input }), "").await.1["result"].take()
    }
}

fn marked(contract: &str) -> BTreeMap<&'static str, &'static Value> {
    let paths = contracts::file(contract)["paths"].as_object().unwrap().values();
    let marked = paths.map(|path| &path["post"]).filter(|op| op.get("x-mcp").is_some());
    marked.map(|op| (op["operationId"].as_str().unwrap(), op)).collect()
}

/// What an answer says, read as JSON.
fn said(result: &Value) -> Value {
    text::parse(result["content"][0]["text"].as_str().unwrap()).unwrap()
}

#[test]
fn only_marked_operations_of_the_reader_are_tools_and_inputs_results_and_errors_pass_through() {
    run(async {
        let calls = Rc::new(RefCell::new(Vec::new()));
        let asked = calls.clone();
        let handle: Handler = Rc::new(move |op, input, _| {
            asked.borrow_mut().push((op, input.clone()));
            async move {
                match input["doc_id"].as_u64() {
                    Some(99) => Err(fault(NOT_FOUND)),
                    Some(98) => panic!("internal detail"),
                    _ => Ok(example(op).1),
                }
            }
            .boxed_local()
        });
        let trial = Trial::start("reader.openapi.json", handle).await;
        assert_eq!(trial.ask("tools/list", json!({}), "Origin: https://other.example").await.0, 403);
        let own = format!("Origin: http://127.0.0.1:{}", trial.port);
        let listed = trial.ask("tools/list", json!({}), &own).await.1;
        let tools = listed["result"]["tools"].as_array().unwrap();
        let marked = marked("reader.openapi.json");
        assert_eq!(tools.len(), marked.len());
        for tool in tools {
            let name = tool["name"].as_str().unwrap();
            assert_eq!(tool["description"], marked[name]["summary"]);
            assert_eq!(tool["annotations"], marked[name]["x-mcp"]);
            assert_eq!(
                (&tool["inputSchema"]["type"], &tool["outputSchema"]["type"]),
                (&"object".into(), &"object".into())
            );
            let (input, output) = example(name);
            let result = trial.call(name, input.clone()).await;
            let (op, passed) = calls.borrow_mut().pop().unwrap();
            assert_eq!((op, passed), (name, input));
            assert_eq!(result["structuredContent"], output);
            assert_eq!(said(&result), output);
        }
        let result = trial.call("get_document", json!({ "doc_id": 99 })).await;
        assert_eq!(result["isError"], true);
        assert_eq!(said(&result), fault(NOT_FOUND).to_json());
        assert_eq!(said(&trial.call("get_document", json!({ "doc_id": 98 })).await), fault(CORE_FAILED).to_json());
        calls.borrow_mut().clear();
        trial.call("get_settings", json!({})).await;
        trial.call("list_project_files", json!({ "project_id": 3, "limit": 201 })).await;
        assert!(calls.borrow().is_empty());
        trial.close.send_replace(true);
    });
}

#[test]
fn the_keeper_offers_exactly_its_tools_with_the_hints_of_the_contract() {
    run(async {
        let trial = Trial::start("admin.openapi.json", Rc::new(|_, _, _| async { Ok(json!({})) }.boxed_local())).await;
        let listed = trial.ask("tools/list", json!({}), "").await.1;
        let tools = listed["result"]["tools"].as_array().unwrap().iter();
        let tools: BTreeMap<_, _> = tools.map(|tool| (tool["name"].as_str().unwrap(), &tool["annotations"])).collect();
        let marked: BTreeMap<_, _> =
            marked("admin.openapi.json").into_iter().map(|(name, op)| (name, &op["x-mcp"])).collect();
        assert_eq!(tools, marked);
        trial.close.send_replace(true);
    });
}

#[test]
fn a_body_that_tells_that_it_is_too_large_is_not_waited_for() {
    run(async {
        let trial = Trial::start("reader.openapi.json", Rc::new(|_, _, _| panic!("nothing was asked"))).await;
        let mut stream = TcpStream::connect(("127.0.0.1", trial.port)).await.unwrap();
        let length = super::LARGEST_BODY + 1;
        let head = format!("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Length: {length}\r\n\r\n", trial.port);
        stream.write_all(head.as_bytes()).await.unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).await.unwrap();
        assert!(answer.starts_with("HTTP/1.1 413 ") && answer.contains("must not exceed 4194304 bytes"));
    });
}

#[test]
fn a_client_of_the_older_form_opens_and_asks_in_events() {
    run(async {
        let trial =
            Trial::start("reader.openapi.json", Rc::new(|op, _, _| async move { Ok(example(op).1) }.boxed_local()))
                .await;
        let ask = async |id: u32, method: &str, params: Value| {
            let message = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
            let answered = trial.send("X-Test: 1", &message).await;
            assert!(answered.status == 200 && answered.head.contains("content-type: text/event-stream"));
            let data = answered.body.strip_prefix("event: message\ndata: ").unwrap().trim_end();
            let mut answer = text::parse(data).unwrap();
            assert_eq!(answer["id"], id);
            answer["result"].take()
        };
        let client = json!({ "name": "test", "version": "1" });
        let hello = json!({ "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": client });
        let opened = ask(1, "initialize", hello).await;
        assert_eq!(opened["protocolVersion"], "2025-06-18");
        assert_eq!(opened["serverInfo"]["name"], contracts::file("reader.openapi.json")["info"]["x-mcp-server"]);
        let notice = json!({ "jsonrpc": "2.0", "method": "notifications/initialized" });
        assert_eq!(trial.send("X-Test: 1", &notice).await.status, 202);
        assert_eq!(
            ask(2, "tools/list", json!({})).await["tools"].as_array().unwrap().len(),
            marked("reader.openapi.json").len()
        );
        let (input, output) = example("check_quote");
        let result = ask(3, "tools/call", json!({ "name": "check_quote", "arguments": input })).await;
        assert_eq!(result["structuredContent"], output);
        trial.close.send_replace(true);
    });
}
