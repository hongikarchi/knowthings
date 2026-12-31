//! Claude's and Codex's way in: one tool for each operation that the contract marks. The protocol has two forms: until
//! 2025-11-25 a client opens with `initialize` and every answer is a stream of events; since 2026-07-28 each request
//! says what it is, and its answer is plain JSON. No session is kept in either.

mod newer;
mod older;
mod route;
mod shapes;
mod tools;
mod zod;

use std::rc::Rc;
use std::time::Duration;

use http_body_util::{BodyExt, LengthLimitError, Limited};
use hyper::body::{Bytes, Incoming};
use hyper::header::{ALLOW, CONNECTION, HeaderValue};
use hyper::http::request::Parts;
use hyper::{Method, Response, StatusCode};
use serde_json::{Value, json};
use tokio::sync::mpsc::UnboundedReceiver;
use tokio::time::{Instant, interval_at};

use super::http::{Body, field, respond, send};
use super::json as text;
use route::{Form, Headers};
pub use tools::Tools;

const LARGEST_BODY: usize = 4 * 1024 * 1024;

// JSON-RPC's own numbers for what went wrong, and the protocol's
const NOT_JSON: i64 = -32700;
const NO_REQUEST: i64 = -32600;
const NO_METHOD: i64 = -32601;
const WRONG_PARAMS: i64 = -32602;
const FAILED: i64 = -32603;
const REFUSED: i64 = -32000;
const HEADERS_DISAGREE: i64 = -32020;
const NO_SUCH_VERSION: i64 = -32022;

/// What went wrong, as the protocol says it.
struct Refusal {
    code: i64,
    message: String,
    data: Option<Value>,
}

impl Refusal {
    fn new(code: i64, message: impl Into<String>) -> Self {
        Refusal { code, message: message.into(), data: None }
    }

    fn with(self, data: Value) -> Self {
        Refusal { data: Some(data), ..self }
    }

    fn into_json(self) -> Value {
        let mut error = json!({ "code": self.code, "message": self.message });
        if let Some(data) = self.data {
            error["data"] = data;
        }
        error
    }

    /// The answer to a request that was understood.
    fn answer(self, id: &Value) -> Value {
        json!({ "jsonrpc": "2.0", "id": id, "error": self.into_json() })
    }
}

impl Tools {
    pub async fn answer(self: Rc<Self>, asked: &Parts, body: Incoming) -> Response<Body> {
        let headers = &asked.headers;
        // A body that tells its length is refused before it comes.
        let length = hyper::body::Body::size_hint(&body).lower();
        let read =
            if length > LARGEST_BODY as u64 { None } else { Some(Limited::new(body, LARGEST_BODY).collect().await) };
        let bytes = match read {
            Some(Ok(read)) => read.to_bytes(),
            Some(Err(error)) if !error.is::<LengthLimitError>() => {
                let refused = Refusal::new(NOT_JSON, "Parse error: the request body could not be read");
                return refuse(StatusCode::BAD_REQUEST, refused, &Value::Null);
            }
            _ => {
                let why = format!("Payload Too Large: Request body must not exceed {LARGEST_BODY} bytes");
                let refused = Refusal::new(REFUSED, why);
                let mut response = refuse(StatusCode::PAYLOAD_TOO_LARGE, refused, &Value::Null);
                response.headers_mut().insert(CONNECTION, HeaderValue::from_static("close"));
                return response;
            }
        };
        if asked.method != Method::POST {
            let refused = Refusal::new(REFUSED, "Method not allowed.");
            let mut response = refuse(StatusCode::METHOD_NOT_ALLOWED, refused, &Value::Null);
            response.headers_mut().insert(ALLOW, HeaderValue::from_static("POST"));
            return response;
        }
        let kind = field(headers, "content-type").unwrap_or_default();
        let kind = kind.split(';').next().unwrap_or_default().trim();
        if !kind.eq_ignore_ascii_case("application/json") {
            let refused = Refusal::new(REFUSED, "Unsupported Media Type: Content-Type must be application/json");
            return refuse(StatusCode::UNSUPPORTED_MEDIA_TYPE, refused, &Value::Null);
        }
        let Some(message) = text::parse_request(&String::from_utf8_lossy(&bytes)) else {
            return older::not_taken(headers).unwrap_or_else(|| {
                let refused = Refusal::new(NOT_JSON, "Parse error: Invalid JSON");
                refuse(StatusCode::BAD_REQUEST, refused, &Value::Null)
            });
        };
        let said = Headers::of(headers);
        match route::form(&said, &message) {
            Ok(Form::Older) => older::answer(self, headers, message),
            Ok(Form::Newer) => newer::answer(self, &said, message).await,
            Err(refused) => refuse(StatusCode::BAD_REQUEST, refused, route::id(&message)),
        }
    }
}

/// The answer to a request that is not let in.
fn refuse(status: StatusCode, refused: Refusal, id: &Value) -> Response<Body> {
    send(status, &json!({ "jsonrpc": "2.0", "error": refused.into_json(), "id": id }))
}

fn event(message: &Value) -> Bytes {
    format!("event: message\ndata: {}\n\n", text::text(message)).into()
}

/// An answer that comes in events, with a sign that keeps the connection when none come.
fn events(pieces: UnboundedReceiver<Bytes>) -> Response<Body> {
    let headers = [
        ("content-type", "text/event-stream"),
        ("cache-control", "no-cache, no-transform"),
        ("x-accel-buffering", "no"),
    ];
    let every = Duration::from_secs(15);
    let sign = (": keepalive\n\n", interval_at(Instant::now() + every, every));
    respond(StatusCode::OK, &headers, Body::Lines(pieces, Some(sign)))
}

#[cfg(test)]
mod tests;
