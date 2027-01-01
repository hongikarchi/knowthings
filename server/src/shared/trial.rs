//! What the tests of both programs need: a core that answers as told, and a client.

use std::net::TcpListener;
use std::rc::Rc;

use futures_util::FutureExt;
use serde_json::Value;
use tempfile::TempDir;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::task::spawn_local;

use super::core::{Call, Progress};
use super::fault::Fault;
use super::work::{Finally, begin};

pub struct Asked {
    pub op: String,
    pub input: Value,
    pub id: Option<String>,
    progress: Option<Progress>,
}

impl Asked {
    pub fn say(&self, progress: Value) {
        self.progress.as_ref().expect("somebody hears the progress")(progress);
    }
}

/// A core that does as told, also when nobody waits for its answer.
pub fn core<F: Future<Output = Result<Value, Fault>> + 'static>(answer: impl Fn(Asked) -> F + 'static) -> Call {
    Rc::new(move |op, input, progress, id| begin(answer(Asked { op: op.into(), input, id, progress })).boxed_local())
}

/// A folder that goes with the test, and its path.
pub fn folder() -> (TempDir, String) {
    let folder = tempfile::tempdir().unwrap();
    let path = folder.path().to_str().unwrap().to_owned();
    (folder, path)
}

/// Lets everything run that waits for nothing.
pub async fn tick() {
    for _ in 0..50 {
        tokio::task::yield_now().await;
    }
}

pub fn free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
}

/// Hands each request's head and its connection to `answer`, until what it gives with the port is dropped.
pub fn serve<F: Future<Output = ()> + 'static>(
    answer: impl Fn(String, TcpStream) -> F + 'static,
) -> (u16, Finally<impl FnMut()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let port = listener.local_addr().unwrap().port();
    let listener = tokio::net::TcpListener::from_std(listener).unwrap();
    let answer = Rc::new(answer);
    let task = spawn_local(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let answer = answer.clone();
            spawn_local(async move {
                let mut head = Vec::new();
                while !head.ends_with(b"\r\n\r\n") {
                    head.push(stream.read_u8().await.unwrap());
                }
                answer(String::from_utf8(head).unwrap(), stream).await;
            });
        }
    });
    (port, Finally(move || task.abort()))
}

pub struct Answered {
    pub status: u16,
    pub head: String,
    pub body: String,
}

/// Sends a request with these lines as its head, and reads the answer to its end.
pub async fn request(port: u16, head: &str, body: &str) -> Answered {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let head = head.trim().replace('\n', "\r\n");
    let head = format!("{head}\r\nConnection: close\r\nContent-Length: {}\r\n\r\n", body.len());
    stream.write_all((head + body).as_bytes()).await.unwrap();
    let mut answer = String::new();
    stream.read_to_string(&mut answer).await.unwrap();
    let (head, body) = answer.split_once("\r\n\r\n").unwrap();
    let mut body = body.to_owned();
    if head.to_lowercase().contains("transfer-encoding: chunked") {
        let mut whole = String::new();
        let mut rest = body.as_str();
        while let Some((size, after)) = rest.split_once("\r\n") {
            let size = usize::from_str_radix(size, 16).unwrap();
            whole += &after[..size];
            rest = &after[size + 2..];
        }
        body = whole;
    }
    Answered { status: head[9..12].parse().unwrap(), head: head.to_lowercase(), body }
}
