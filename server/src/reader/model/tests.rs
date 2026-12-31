use std::cell::{Cell, RefCell};
use std::rc::Rc;

use tokio::io::AsyncWriteExt;
use tokio::net::TcpStream;
use tokio::time::sleep;

use super::*;
use crate::shared::trial::{folder, serve};
use crate::shared::work::run;

/// A server of one file that misbehaves as told.
struct Web {
    mode: Cell<&'static str>,
    packed: Vec<u8>,
    /// The head of each request.
    asked: RefCell<Vec<String>>,
}

impl Web {
    fn from(&self, at: usize) -> Option<u64> {
        let asked = self.asked.borrow();
        let range = asked[at].lines().find_map(|line| line.strip_prefix("range: bytes="));
        range.map(|range| range.trim_end_matches('-').parse().unwrap())
    }

    async fn answer(self: Rc<Self>, head: String, mut stream: TcpStream) {
        self.asked.borrow_mut().push(head.to_lowercase());
        let from = self.from(self.asked.borrow().len() - 1);
        let mode = self.mode.get();
        let start = if mode == "whole" { 0 } else { from.unwrap_or(0) as usize };
        let mut bytes = self.packed[start..].to_vec();
        let (status, more) = match mode {
            "gone" => ("404 Not Found", String::new()),
            "moved" => ("302 Found", "Location: /elsewhere?sig=a%2Fb\r\n".into()),
            _ if start > 0 => ("206 Partial Content", String::new()),
            _ => ("200 OK", String::new()),
        };
        let sent = match mode {
            "gone" | "moved" => 0,
            "cut" => 100_000,
            "silent" | "quit" => 50_000,
            _ => bytes.len(),
        };
        if mode == "damaged" {
            bytes[9] ^= 1;
        }
        let length = if status.starts_with(['3', '4']) { 0 } else { bytes.len() };
        let head = format!("HTTP/1.1 {status}\r\n{more}Content-Length: {length}\r\nConnection: close\r\n\r\n");
        let _ = stream.write_all(head.as_bytes()).await;
        let _ = stream.write_all(&bytes[..sent]).await;
        let _ = stream.flush().await;
        if mode == "moved" {
            self.mode.set("ranges");
        }
        sleep(Duration::from_millis(if matches!(mode, "silent" | "quit") { 1000 } else { 100 })).await;
    }
}

/// Bytes that zstd cannot make smaller.
fn noise(length: usize) -> Vec<u8> {
    let mut state = 1u64;
    let mut next = || {
        state = state.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        (state >> 40) as u8
    };
    (0..length).map(|_| next()).collect()
}

fn names(folder: &str) -> Vec<String> {
    fs::read_dir(folder).unwrap().map(|file| file.unwrap().file_name().into_string().unwrap()).collect()
}

#[test]
fn the_model_survives_a_cut_quitting_silence_damage_and_a_server_without_ranges() {
    run(async {
        let model = noise(300_000);
        let packed = zstd::encode_all(&model[..], 3).unwrap();
        let sha256 = Sha256::digest(&packed).iter().map(|byte| format!("{byte:02x}")).collect();
        let file = Packed { name: "model-1.onnx.zst".into(), size: packed.len() as u64, sha256 };
        let web = Rc::new(Web { mode: Cell::new("cut"), packed: packed.clone(), asked: RefCell::default() });
        let server = web.clone();
        let (port, _serving) = serve(move |head, stream| server.clone().answer(head, stream));
        let (_home, home) = folder();
        let part = files::join(&home, "model-1.onnx.zst.part");
        let quit = watch::channel(false).0;
        let received = Cell::new(0);
        let get = async || {
            quit.send_replace(false);
            let report = |held| {
                received.set(held);
                if web.mode.get() == "quit" {
                    quit.send_replace(true);
                }
            };
            let address = format!("http://127.0.0.1:{port}/v1");
            meaning_model(&home, &address, &file, &quit.subscribe(), Duration::from_millis(300), report).await
        };

        for mode in ["cut", "quit", "silent", "gone"] {
            web.mode.set(mode);
            let failed = get().await.unwrap_err();
            assert_eq!(failed.message == stopped().message, mode == "quit", "{mode}");
            assert_eq!(failed.message.ends_with("404"), mode == "gone", "{mode}");
        }
        // Each try goes on from what is there, also where the address leads elsewhere.
        web.mode.set("moved");
        let path = get().await.unwrap();
        assert!(fs::read(&path).unwrap() == model);
        assert_eq!(received.get(), file.size);
        let from = |at| web.from(at).unwrap();
        assert_eq!(web.from(0), None);
        assert!(from(1) > 0 && from(2) > from(1) && from(3) > from(2) && from(4) == from(3) && from(5) == from(3));
        assert_eq!(names(&home), ["model-1.onnx"]);
        let asked = web.asked.take();
        assert!(asked[4].starts_with("get /v1/model-1.onnx.zst ") && asked[5].starts_with("get /elsewhere?sig=a%2fb "));
        // A request tells nothing of who asks.
        let known = ["get ", "host: ", "accept: */*", "accept-encoding: identity", "range: "];
        assert!(
            asked
                .iter()
                .flat_map(|head| head.trim().lines())
                .all(|line| known.iter().any(|known| line.starts_with(known)))
        );
        // It is there now.
        assert_eq!(get().await.unwrap(), path);
        assert!(web.asked.borrow().is_empty());

        // Quitting while it is unpacked leaves everything to go on without the server.
        fs::remove_file(&path).unwrap();
        fs::write(&part, &packed).unwrap();
        fs::write(format!("{path}.new"), &model[..1000]).unwrap();
        let stop = watch::channel(true).0.subscribe();
        let stopping = meaning_model(&home, "", &file, &stop, SECOND, |_| {});
        assert_eq!(stopping.await.unwrap_err().message, stopped().message);
        assert!(fs::read(get().await.unwrap()).unwrap() == model);
        assert!(web.asked.borrow().is_empty());
        assert_eq!(names(&home), ["model-1.onnx"]);

        // Damage is thrown away and loaded again, once.
        fs::remove_file(&path).unwrap();
        web.mode.set("damaged");
        assert_eq!(get().await.unwrap_err().message, DAMAGED.1);
        assert_eq!(web.asked.borrow().len(), 2);
        assert!(names(&home).is_empty());

        // A saved piece is no use to a server that sends the whole file, and neither is one that is too long.
        for length in [1000, packed.len() + 1] {
            web.mode.set("whole");
            fs::write(&part, [&packed[..], b"x"].concat().split_at(length).0).unwrap();
            assert!(fs::read(get().await.unwrap()).unwrap() == model);
            fs::remove_file(&path).unwrap();
        }
    });
}

const SECOND: Duration = Duration::from_secs(1);
