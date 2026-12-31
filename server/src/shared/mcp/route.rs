//! Which form of the protocol a request is in. Its body says so; the headers must not say something else.

use super::shapes::{ANSWER, CAPABILITIES_KEY, INITIALIZE, NOTICE, REQUEST, SELF, VERSION_KEY};
use super::{HEADERS_DISAGREE, NO_REQUEST, Refusal, WRONG_PARAMS, field};
use hyper::HeaderMap;
use serde_json::{Value, json};

/// The first version of the newer form, and the one this server speaks. A version is a date, so the later is the larger.
pub const NEWER: &str = "2026-07-28";
const MISSING: &str = "missing";

pub enum Form {
    Older,
    Newer,
}

/// What the headers repeat of the body.
pub struct Headers {
    pub version: Option<String>,
    pub method: Option<String>,
    pub name: Option<String>,
}

impl Headers {
    pub fn of(headers: &HeaderMap) -> Self {
        Headers {
            version: field(headers, "mcp-protocol-version"),
            method: field(headers, "mcp-method"),
            name: field(headers, "mcp-name"),
        }
    }
}

/// A request's own id, as far as it can be read.
pub fn id(body: &Value) -> &Value {
    match &body["id"] {
        id if body["method"].is_string() && (id.is_string() || id.is_number()) => id,
        _ => &Value::Null,
    }
}

/// The headers say something else than the body.
pub fn disagree(header: &str, body: &str) -> Refusal {
    let message = format!("Bad Request: the request headers and body disagree: {body}");
    Refusal::new(HEADERS_DISAGREE, message).with(json!({ "mismatch": { "header": header, "body": body } }))
}

/// The version a message says it is of; a version that is no text counts as said.
pub fn version(message: &Value) -> Option<&Value> {
    message["params"]["_meta"].get(VERSION_KEY)
}

pub fn form(headers: &Headers, body: &Value) -> Result<Form, Refusal> {
    if let Value::Array(messages) = body {
        return several(messages);
    }
    if ANSWER.fits(body) {
        return Ok(Form::Older);
    }
    if REQUEST.fits(body) {
        return request(headers, body);
    }
    if NOTICE.fits(body) {
        return notice(headers, body);
    }
    let message = "Bad Request: the request body is not a valid JSON-RPC message";
    Err(Refusal::new(NO_REQUEST, message))
}

/// Only the older form has several messages in one request.
fn several(messages: &[Value]) -> Result<Form, Refusal> {
    let refuse = |why: &str| Err(Refusal::new(NO_REQUEST, format!("Bad Request: {why}")));
    if messages.is_empty() {
        return refuse("empty JSON-RPC batch");
    }
    for message in messages {
        if version(message).is_some() {
            return refuse(&format!(
                "JSON-RPC batches may not contain requests for protocol revision {NEWER} or later"
            ));
        }
        if !(REQUEST.fits(message) || NOTICE.fits(message) || ANSWER.fits(message)) {
            return refuse("JSON-RPC batch contains an invalid message");
        }
    }
    Ok(Form::Older)
}

fn request(headers: &Headers, body: &Value) -> Result<Form, Refusal> {
    let method = body["method"].as_str().unwrap_or_default();
    let meta = &body["params"]["_meta"];
    let newer = headers.version.as_deref().filter(|version| *version >= NEWER);
    let said = version(body);
    if method == "initialize" && !(said.is_some_and(is_newer) && wrong_with(meta).is_empty()) {
        return match newer {
            Some(version) => Err(disagree(
                version,
                "an initialize request (legacy handshake) was sent with a modern MCP-Protocol-Version header",
            )),
            None => Ok(Form::Older),
        };
    }
    if said.is_some() {
        if let Some((key, problem)) = wrong_with(meta).into_iter().next() {
            return Err(wrong_self(&key, &problem));
        }
        agree(headers, said, method, "body", true)?;
        return Ok(Form::Newer);
    }
    let Some(version) = newer else {
        return Ok(Form::Older);
    };
    let mut missing = vec!["_meta".to_owned()];
    if meta.is_object() {
        let wrong = wrong_with(meta).into_iter();
        missing = wrong.filter(|(_, problem)| problem == MISSING).map(|(key, _)| key).collect();
    }
    let message = format!(
        "Invalid params: the MCP-Protocol-Version header names protocol revision {version}, but the request is missing \
         the required per-request envelope key(s): {}",
        missing.join(", ")
    );
    Err(Refusal::new(WRONG_PARAMS, message).with(json!({ "envelope": { "missing": missing } })))
}

fn notice(headers: &Headers, body: &Value) -> Result<Form, Refusal> {
    let method = body["method"].as_str().unwrap_or_default();
    let said = version(body);
    if said.is_some_and(|said| !said.is_string()) {
        let wrong = wrong_with(&body["params"]["_meta"]).into_iter();
        let mut version = wrong.filter(|(key, _)| key == VERSION_KEY);
        let (key, problem) = version.next().unwrap_or_default();
        return Err(wrong_self(&key, &problem));
    }
    let newer = said.is_some_and(is_newer) || said.is_none() && headers.version.as_deref() >= Some(NEWER);
    agree(headers, said, method, "notification", newer)?;
    Ok(if said.is_some() || newer { Form::Newer } else { Form::Older })
}

fn is_newer(version: &Value) -> bool {
    version.as_str().is_some_and(|version| version >= NEWER)
}

/// Holds the version and, when the message is of the newer form, the method of the headers against the body's.
fn agree(headers: &Headers, said: Option<&Value>, method: &str, what: &str, newer: bool) -> Result<(), Refusal> {
    let said = said.and_then(Value::as_str);
    if let (Some(header), Some(said)) = (&headers.version, said)
        && header != said
    {
        let body = format!(
            "the {what} envelope names protocol version {said} but the MCP-Protocol-Version header names {header}"
        );
        return Err(disagree(header, &body));
    }
    if let Some(header) = &headers.method
        && newer
        && header != method
    {
        let what = if what == "body" { "body" } else { "notification body" };
        let body = format!("the {what} names method {method} but the Mcp-Method header names {header}");
        return Err(disagree(header, &body));
    }
    Ok(())
}

fn wrong_self(key: &str, problem: &str) -> Refusal {
    let message = format!("Invalid _meta envelope for protocol revision {NEWER}: {key}: {problem}");
    Refusal::new(WRONG_PARAMS, message).with(json!({ "envelope": { "key": key, "problem": problem } }))
}

/// What is wrong with what a request says of itself, by key: first the keys that are missing.
fn wrong_with(meta: &Value) -> Vec<(String, String)> {
    let needed = [VERSION_KEY, CAPABILITIES_KEY];
    let missing: Vec<&str> = needed.into_iter().filter(|key| meta.get(key).is_none()).collect();
    let mut wrong: Vec<_> = missing.iter().map(|key| (key.to_string(), MISSING.into())).collect();
    for problem in SELF.check(meta).err().unwrap_or_default() {
        let key = problem.at();
        if !missing.contains(&key.as_str()) {
            wrong.push((key, problem.message));
        }
    }
    wrong
}

/// Whether a message of the older form opens a session.
pub fn opens(message: &Value) -> bool {
    INITIALIZE.fits(message)
}
