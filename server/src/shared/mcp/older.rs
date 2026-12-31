//! The older form: the client opens with `initialize`, and every answer comes as events.

use std::cell::RefCell;
use std::rc::Rc;

use hyper::body::Bytes;
use hyper::{HeaderMap, Response, StatusCode};
use serde_json::{Value, json};
use tokio::sync::mpsc;
use tokio::task::spawn_local;

use super::shapes::{INITIALIZE, LIST};
use super::zod::{Shape, error_text};
use super::{
    Body, FAILED, NO_METHOD, NO_REQUEST, REFUSED, Refusal, Tools, event, events, field, refuse, respond, route,
};

const VERSIONS: [&str; 5] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"];
const MOST_AT_ONCE: usize = 100;

/// The refusal of a client that would not take the answer in the form it comes in.
pub fn not_taken(headers: &HeaderMap) -> Option<Response<Body>> {
    let accept = field(headers, "accept").unwrap_or_default();
    if accept.contains("application/json") && accept.contains("text/event-stream") {
        return None;
    }
    let why = "Not Acceptable: Client must accept both application/json and text/event-stream";
    Some(refuse(StatusCode::NOT_ACCEPTABLE, Refusal::new(REFUSED, why), &Value::Null))
}

pub fn answer(tools: Rc<Tools>, headers: &HeaderMap, body: Value) -> Response<Body> {
    if let Some(refused) = not_taken(headers) {
        return refused;
    }
    let messages = match body {
        Value::Array(messages) => messages,
        one => vec![one],
    };
    if let Some(refused) = wrong_with(headers, &messages) {
        return refuse(StatusCode::BAD_REQUEST, refused, &Value::Null);
    }
    let is_request = |message: &Value| message.get("method").is_some() && message.get("id").is_some();
    let requests: Vec<Value> = messages.into_iter().filter(is_request).collect();
    if requests.is_empty() {
        return respond(StatusCode::ACCEPTED, &[], Body::Whole(Bytes::new()));
    }
    // The events end when each id has its answer, also when it was used twice. What the rest asks is done all the same.
    let (sender, pieces) = mpsc::unbounded_channel();
    let waiting: Vec<Value> = requests.iter().map(|request| request["id"].clone()).collect();
    let open = Rc::new(RefCell::new((waiting, Some(sender))));
    for request in requests {
        let (tools, open) = (tools.clone(), open.clone());
        spawn_local(async move {
            let id = &request["id"];
            let answer = match answer_one(&tools, &request).await {
                Ok(result) => json!({ "result": result, "jsonrpc": "2.0", "id": id }),
                Err(refused) => refused.answer(id),
            };
            let (waiting, sender) = &mut *open.borrow_mut();
            if let Some(sender) = sender {
                // Nobody may be listening any more.
                let _ = sender.send(event(&answer));
            }
            waiting.retain(|other| other != id);
            if waiting.is_empty() {
                *sender = None;
            }
        });
    }
    events(pieces)
}

fn wrong_with(headers: &HeaderMap, messages: &[Value]) -> Option<Refusal> {
    let invalid = |why: String| Some(Refusal::new(NO_REQUEST, format!("Invalid Request: {why}")));
    if messages.len() > MOST_AT_ONCE {
        return invalid(format!("Batch must not exceed {MOST_AT_ONCE} messages"));
    }
    if messages.iter().any(route::opens) {
        if messages.len() > 1 {
            return invalid("Only one initialization request is allowed".into());
        }
        return None;
    }
    let version = field(headers, "mcp-protocol-version")?;
    if VERSIONS.contains(&version.as_str()) {
        return None;
    }
    let known = VERSIONS.join(", ");
    let message = format!("Bad Request: Unsupported protocol version: {version} (supported versions: {known})");
    Some(Refusal::new(REFUSED, message))
}

async fn answer_one(tools: &Tools, request: &Value) -> Result<Value, Refusal> {
    let check = |shape: &Shape| shape.check(request).map_err(|wrong| Refusal::new(FAILED, error_text(&wrong)));
    match request["method"].as_str().unwrap_or_default() {
        "ping" => Ok(json!({})),
        "initialize" => {
            let asked = check(&INITIALIZE)?;
            let asked = asked["params"]["protocolVersion"].as_str().unwrap_or_default();
            let version = if VERSIONS.contains(&asked) { asked } else { VERSIONS[0] };
            Ok(json!({
                "protocolVersion": version,
                "capabilities": Tools::capabilities(),
                "serverInfo": tools.server(),
            }))
        }
        "tools/list" => check(&LIST).map(|_| tools.list()),
        "tools/call" => tools.call(request).await,
        _ => Err(Refusal::new(NO_METHOD, "Method not found")),
    }
}
