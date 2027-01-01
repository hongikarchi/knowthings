//! The address of a program: its page, one route for each operation of the contract, and `/mcp`.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::convert::Infallible;
use std::pin::{Pin, pin};
use std::rc::Rc;
use std::task::{Context, Poll};
use std::time::Duration;

use futures_util::future::LocalBoxFuture;
use http_body_util::BodyExt;
use hyper::body::{Bytes, Frame, Incoming, SizeHint};
use hyper::header::{CONTENT_DISPOSITION, CONTENT_TYPE, HOST, HeaderName, HeaderValue};
use hyper::server::conn::http1;
use hyper::service::service_fn;
use hyper::{HeaderMap, Method, Request, Response, StatusCode, Version};
use hyper_util::rt::{TokioIo, TokioTimer};
use serde_json::{Value, json};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, oneshot, watch};
use tokio::task::spawn_local;
use tokio::time::{Interval, sleep};

use super::core::{Progress, Reply};
use super::fault::{BAD_INPUT, CORE_FAILED, Fault, fault};
use super::mcp::Tools;
use super::schema::Schema;
use super::work::{aside, begin};
use super::{contracts, files, json};

/// Does an operation of the contract. Its input fits the contract already.
pub type Handler = Rc<dyn Fn(&'static str, Value, Progress) -> Reply>;
pub type Export = Rc<dyn Fn() -> LocalBoxFuture<'static, Result<String, Fault>>>;

/// The page runs only the scripts it came with and is never shown inside another page.
const POLICY: &str = "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/// How many bytes the headers of a request may have.
const MOST_HEADERS: usize = 16 << 10;

fn status(code: &str) -> StatusCode {
    match code {
        "bad_input" => StatusCode::BAD_REQUEST,
        "origin_refused" => StatusCode::FORBIDDEN,
        "not_found" => StatusCode::NOT_FOUND,
        "already_rated" | "not_the_asker" | "request_running" | "update_running" => StatusCode::CONFLICT,
        _ => StatusCode::SERVICE_UNAVAILABLE,
    }
}

fn kind(ending: &str) -> Option<&'static str> {
    Some(match ending {
        ".html" => "text/html; charset=utf-8",
        ".js" => "text/javascript",
        ".css" => "text/css",
        ".woff2" => "font/woff2",
        ".svg" => "image/svg+xml",
        ".png" => "image/png",
        ".ico" => "image/x-icon",
        _ => return None,
    })
}

/// What is answered: a whole text, or lines as they come, with a sign now and then that keeps a quiet connection.
pub enum Body {
    Whole(Bytes),
    Lines(mpsc::UnboundedReceiver<Bytes>, Option<(&'static str, Interval)>),
}

impl hyper::body::Body for Body {
    type Data = Bytes;
    type Error = Infallible;

    fn poll_frame(mut self: Pin<&mut Self>, context: &mut Context) -> Poll<Option<Result<Frame<Bytes>, Infallible>>> {
        let next = match &mut *self {
            Body::Whole(bytes) if bytes.is_empty() => Poll::Ready(None),
            Body::Whole(bytes) => Poll::Ready(Some(std::mem::take(bytes))),
            Body::Lines(lines, sign) => match (lines.poll_recv(context), sign) {
                (Poll::Pending, Some((sign, due))) => due.poll_tick(context).map(|_| Some(Bytes::from(*sign))),
                (next, _) => next,
            },
        };
        next.map(|bytes| bytes.map(|bytes| Ok(Frame::data(bytes))))
    }

    fn is_end_stream(&self) -> bool {
        matches!(self, Body::Whole(bytes) if bytes.is_empty())
    }

    fn size_hint(&self) -> SizeHint {
        match self {
            Body::Whole(bytes) => SizeHint::with_exact(bytes.len() as u64),
            Body::Lines(..) => SizeHint::default(),
        }
    }
}

pub fn respond(status: StatusCode, headers: &[(&'static str, &'static str)], body: Body) -> Response<Body> {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let every =
        [("cache-control", "no-store"), ("x-content-type-options", "nosniff"), ("content-security-policy", POLICY)];
    for (name, value) in every.iter().chain(headers) {
        response.headers_mut().insert(HeaderName::from_static(name), HeaderValue::from_static(value));
    }
    response
}

pub fn send(status: StatusCode, value: &Value) -> Response<Body> {
    respond(status, &[("content-type", "application/json")], Body::Whole(json::text(value).into()))
}

fn empty(status: StatusCode) -> Response<Body> {
    respond(status, &[], Body::Whole(Bytes::new()))
}

fn refuse(fault: &Fault) -> Response<Body> {
    let error = fault.shown();
    send(status(error["code"].as_str().unwrap_or_default()), &error)
}

/// A header as text. Of two with one name the first counts, or both do, as with every server for JavaScript.
pub fn field(headers: &HeaderMap, name: &str) -> Option<String> {
    let text = |value: &HeaderValue| value.as_bytes().iter().map(|&byte| byte as char).collect::<String>();
    let all: Vec<String> = headers.get_all(name).iter().map(text).collect();
    match name {
        "host" | "content-type" => all.into_iter().next(),
        _ => (!all.is_empty()).then(|| all.join(", ")),
    }
}

struct Route {
    op: &'static str,
    input: Schema<'static>,
}

pub struct Server {
    origin: String,
    index: &'static str,
    root: String,
    routes: HashMap<&'static str, Route>,
    tools: Rc<Tools>,
    handle: Handler,
    diagnostics: Option<Export>,
}

/// Where a program listens: the address of its contract, or for a trial another port of this PC.
pub fn origin(doc: &'static Value) -> String {
    match std::env::var("KNOWTHINGS_TEST_PORT") {
        Ok(port) if !port.is_empty() => format!("http://127.0.0.1:{port}"),
        _ => doc["servers"][0]["url"].as_str().expect("an address").into(),
    }
}

impl Server {
    /// `contract` is the file that names the operations, `root` the folder of the page.
    pub fn new(
        contract: &str,
        origin: String,
        root: String,
        index: &'static str,
        handle: Handler,
        diagnostics: Option<Export>,
    ) -> Rc<Self> {
        let doc = contracts::file(contract);
        let own = Schema { file: doc, rule: doc };
        let paths = doc["paths"].as_object().expect("the paths of the contract");
        let routes = paths.iter().map(|(path, item)| {
            let schema = &item["post"]["requestBody"]["content"]["application/json"]["schema"]["$ref"];
            let op = item["post"]["operationId"].as_str().expect("the name of an operation");
            (path.as_str(), Route { op, input: own.at(schema.as_str().expect("the input of an operation")) })
        });
        let tools = Tools::new(own, handle.clone());
        Rc::new(Server { origin, index, root, routes: routes.collect(), tools, handle, diagnostics })
    }

    pub fn origin(&self) -> &str {
        &self.origin
    }

    /// The host and the port of the address.
    fn host(&self) -> &str {
        self.origin.strip_prefix("http://").unwrap_or(&self.origin)
    }

    /// Takes requests until `closed` says so, and then ends what is open when it is answered.
    pub async fn listen(self: Rc<Self>, closed: watch::Receiver<bool>) -> std::io::Result<()> {
        let listener = TcpListener::bind(self.host()).await?;
        spawn_local(self.accept(listener, closed));
        Ok(())
    }

    async fn accept(self: Rc<Self>, listener: TcpListener, mut closed: watch::Receiver<bool>) {
        let until = closed.clone();
        loop {
            tokio::select! {
                _ = closed.wait_for(|closed| *closed) => return,
                accepted = listener.accept() => match accepted {
                    Ok((stream, _)) => drop(spawn_local(self.clone().connection(stream, until.clone()))),
                    // Out of handles: the next one may have better luck.
                    Err(_) => sleep(Duration::from_millis(50)).await,
                },
            }
        }
    }

    async fn connection(self: Rc<Self>, stream: TcpStream, mut closed: watch::Receiver<bool>) {
        let _ = stream.set_nodelay(true);
        let service = service_fn(|request| {
            let server = self.clone();
            async move { Ok::<_, Infallible>(server.answer(request).await) }
        });
        let mut builder = http1::Builder::new();
        builder.timer(TokioTimer::new()).header_read_timeout(Duration::from_secs(60)).max_buf_size(MOST_HEADERS);
        let mut connection = pin!(builder.serve_connection(TokioIo::new(stream), service));
        // How a connection ends is the client's affair.
        tokio::select! {
            _ = connection.as_mut() => return,
            _ = closed.wait_for(|closed| *closed) => connection.as_mut().graceful_shutdown(),
        }
        let _ = connection.await;
    }

    async fn answer(self: Rc<Self>, request: Request<Incoming>) -> Response<Body> {
        if request.version() == Version::HTTP_11 && !request.headers().contains_key(HOST) {
            return empty(StatusCode::BAD_REQUEST);
        }
        self.dispatch(request).await.unwrap_or_else(|fault| refuse(&fault))
    }

    async fn dispatch(self: Rc<Self>, request: Request<Incoming>) -> Result<Response<Body>, Fault> {
        let (head, body) = request.into_parts();
        let own = field(&head.headers, "host").as_deref() == Some(self.host())
            && field(&head.headers, "origin").is_none_or(|origin| origin == self.origin);
        let target = head.uri.to_string();
        let path = target.split('?').next().unwrap_or_default();
        let get = head.method == Method::GET;
        if own && path == "/mcp" {
            return Ok(self.tools.clone().answer(&head, body).await);
        }
        let route = self.routes.get(path).filter(|_| own && head.method == Method::POST);
        let is_json = field(&head.headers, CONTENT_TYPE.as_str())
            .is_some_and(|kind| kind.split(';').next() == Some("application/json"));
        let Some(route) = route.filter(|_| is_json) else {
            // What nobody reads is let through, so that the client gets to its answer.
            spawn_local(drain(body));
            if !own {
                return Err(fault(("origin_refused", "알것 화면에서만 요청할 수 있습니다.")));
            }
            return match (&self.diagnostics, route) {
                (Some(diagnostics), _) if get && path == "/diagnostics.jsonl" => {
                    let lines = diagnostics().await;
                    let answer = lines.map(|lines| respond(StatusCode::OK, &[], Body::Whole(lines.into())));
                    let mut answer = answer.unwrap_or_else(|fault| refuse(&fault));
                    // An error is a file too, so that the window stays on its page.
                    let file = HeaderValue::from_static("attachment; filename=\"diagnostics.jsonl\"");
                    answer.headers_mut().insert(CONTENT_DISPOSITION, file);
                    Ok(answer)
                }
                _ if get => Ok(self.page(if path == "/" { self.index } else { path }).await),
                (_, Some(_)) => Err(fault(BAD_INPUT)),
                _ => Ok(empty(StatusCode::NOT_FOUND)),
            };
        };
        let bytes = body.collect().await.map(|body| body.to_bytes()).unwrap_or_default();
        let input = json::parse_request(&String::from_utf8_lossy(&bytes)).unwrap_or_default();
        if !route.input.fits(&input) {
            return Err(fault(BAD_INPUT));
        }
        match route.op {
            "create_answer" => self.lines(route.op, "answer", input).await,
            "copy_database" => self.lines(route.op, "database", input).await,
            op => Ok(send(StatusCode::OK, &begin((self.handle)(op, input, Rc::new(|_| {}))).await?)),
        }
    }

    async fn page(&self, path: &str) -> Response<Body> {
        let path = path.trim_end_matches('/');
        let name = path.rsplit('/').next().unwrap_or_default();
        let ending = name.rfind('.').filter(|&at| at > 0).map_or("", |at| &name[at..]);
        let plain = |byte: u8| byte.is_ascii_alphanumeric() || b"_./-".contains(&byte);
        let Some(kind) =
            kind(ending).filter(|_| path.starts_with('/') && path.bytes().all(plain) && !path.contains(".."))
        else {
            return empty(StatusCode::NOT_FOUND);
        };
        let file = files::exact(&files::join(&self.root, path));
        match aside(|| std::fs::read(file)).await {
            Ok(content) => respond(StatusCode::OK, &[("content-type", kind)], Body::Whole(content.into())),
            Err(_) => empty(StatusCode::NOT_FOUND),
        }
    }

    /// Answers with a line for each step and one for the result, under its name. The work goes on without the client.
    async fn lines(&self, op: &'static str, name: &'static str, input: Value) -> Result<Response<Body>, Fault> {
        let (lines, sent) = mpsc::unbounded_channel();
        let lines = RefCell::new(Some(lines));
        let (begun, beginning) = oneshot::channel();
        let begun = Cell::new(Some(begun));
        let out = Rc::new(move |value: Value, last: bool| {
            if let Some(begun) = begun.take() {
                // An error before the first line has a status of its own.
                let refused = last && value.get("error").is_some();
                let _ = begun.send(if refused { Err(value.clone()) } else { Ok(()) });
            }
            if let Some(lines) = &*lines.borrow() {
                let _ = lines.send(Bytes::from(json::text(&value) + "\n"));
            }
            if last {
                lines.take();
            }
        });
        let progress = out.clone();
        let progress = move |step: Value| {
            let whole = step.get("draft").is_some_and(|draft| !draft.is_null());
            progress(if whole { step } else { json!({ "progress": step }) }, false);
        };
        let work = begin((self.handle)(op, input, Rc::new(progress)));
        spawn_local(async move {
            let last =
                work.await.map_or_else(|fault| json!({ "error": fault.shown() }), |result| json!({ name: result }));
            out(last, true);
        });
        match beginning.await {
            Ok(Ok(())) => {}
            Ok(Err(refused)) => return Err(Fault::read(&refused["error"])),
            Err(_) => return Err(fault(CORE_FAILED)),
        }
        let headers = [("content-type", "application/x-ndjson; charset=utf-8")];
        Ok(respond(StatusCode::OK, &headers, Body::Lines(sent, None)))
    }
}

async fn drain(mut body: Incoming) {
    while let Some(Ok(_)) = body.frame().await {}
}

#[cfg(test)]
mod tests {
    use futures_util::FutureExt;

    use super::*;
    use crate::shared::trial::{Answered, free_port, request};
    use crate::shared::work::run;

    /// A program's server on a free port. Its diagnostics cannot be read.
    async fn serve(contract: &str, handle: Handler) -> (u16, watch::Sender<bool>) {
        let port = free_port();
        let page = concat!(env!("CARGO_MANIFEST_DIR"), "/../web").to_owned();
        let export: Export = Rc::new(|| async { Err(Fault::unknown("no diagnostics")) }.boxed_local());
        let origin = format!("http://127.0.0.1:{port}");
        let server = Server::new(contract, origin, page, "/index.html", handle, Some(export));
        let (close, closed) = watch::channel(false);
        server.listen(closed).await.unwrap();
        (port, close)
    }

    async fn post(port: u16, op: &str, more: &str, body: &str) -> Answered {
        let head = format!("POST /api/{op} HTTP/1.1\nHost: 127.0.0.1:{port}\nContent-Type: application/json{more}");
        request(port, &head, body).await
    }

    #[test]
    fn only_the_own_origin_a_fitting_input_and_a_known_route_reach_the_handler() {
        run(async {
            let handle: Handler = Rc::new(|op, _, progress| {
                async move {
                    match op {
                        "create_answer" => {
                            progress(json!({ "step": "search" }));
                            Err(fault(("stopped", "중지")))
                        }
                        "get_database" => panic!("a fault in one request"),
                        _ => Ok(json!({})),
                    }
                }
                .boxed_local()
            });
            let (port, close) = serve("reader.openapi.json", handle).await;
            assert_eq!(post(port, "get_settings", "\nOrigin: https://other.example", "{}").await.status, 403);
            assert_eq!(post(port, "get_settings", "", "{}").await.status, 200);
            assert_eq!(post(port, "open_file", "", r#"{"doc_id":1,"path":"wrong","what":"file"}"#).await.status, 400);
            assert_eq!(post(port, "open_database", "", "{}").await.status, 404);
            // It ends neither the program nor what is asked next.
            let failed = post(port, "get_database", "", "{}").await;
            assert_eq!((failed.status, json::parse(&failed.body).unwrap()), (503, fault(CORE_FAILED).to_json()));
            let own = format!("\nOrigin: http://127.0.0.1:{port}");
            let answered = post(port, "create_answer", &own, r#"{"question":"비?","request_id":"a"}"#).await;
            let lines: Vec<_> = answered.body.trim().split('\n').map(|line| json::parse(line).unwrap()).collect();
            let stopped = json!({ "error": { "code": "stopped", "message": "중지" } });
            assert_eq!(lines, [json!({ "progress": { "step": "search" } }), stopped]);
            close.send_replace(true);
        });
    }

    #[test]
    fn a_page_of_either_program_runs_its_own_scripts_and_stands_in_a_window_of_its_own() {
        run(async {
            for contract in ["reader.openapi.json", "admin.openapi.json"] {
                let (port, close) = serve(contract, Rc::new(|_, _, _| async { Ok(json!({})) }.boxed_local())).await;
                let answered = request(port, &format!("GET / HTTP/1.1\nHost: 127.0.0.1:{port}"), "").await;
                let policy = answered.head.lines().find_map(|line| line.strip_prefix("content-security-policy: "));
                let rules = ["script-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'"];
                assert_eq!(policy.unwrap().split("; ").collect::<Vec<_>>(), rules);
                let get = async |path: &str, more: &str| {
                    request(port, &format!("GET {path} HTTP/1.1\nHost: 127.0.0.1:{port}{more}"), "").await
                };
                assert_eq!((answered.status, get("/index.html/", "").await.status), (200, 200));
                assert_eq!(get("/package.json", "").await.status, 404);
                assert_eq!(get("/", &format!("\nCookie: {}", "a".repeat(MOST_HEADERS))).await.status, 431);
                // The window saves an error of the diagnostics too. Shown, it would take the place of the page.
                let failed = get("/diagnostics.jsonl", "").await;
                assert!(failed.status == 503 && failed.head.contains("content-disposition: attachment"));
                close.send_replace(true);
            }
        });
    }
}
