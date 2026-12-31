//! The meaning model: downloaded once, checked, and kept unpacked.

use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::PathBuf;
use std::time::Duration;

use http_body_util::{BodyExt, Empty};
use hyper::body::{Bytes, Incoming};
use hyper::header::{ACCEPT, ACCEPT_ENCODING, LOCATION, RANGE};
use hyper::{Request, Response, StatusCode, Uri};
use hyper_tls::HttpsConnector;
use hyper_util::client::legacy::Client;
use hyper_util::rt::TokioExecutor;
use sha2::{Digest, Sha256};
use tokio::sync::{mpsc, watch};
use tokio::time::{Instant, timeout_at};

use crate::shared::fault::{Fault, NO_SPACE, Said, fault};
use crate::shared::files;
use crate::shared::work::aside;

/// The packed file, as the pointer of the parts names it (`contracts/parts.schema.json`).
#[derive(Clone)]
pub struct Packed {
    pub name: String,
    pub size: u64,
    pub sha256: String,
}

/// True once the program quits.
pub type Quit = watch::Receiver<bool>;

const DAMAGED: Said = ("core_failed", "받은 의미 모델이 원본과 다릅니다. 관리자에게 알려 주세요.");
/// As many as a browser follows.
const MOST_REDIRECTS: usize = 20;

fn stopped() -> Fault {
    Fault::unknown("the program quits")
}

/// Does some work, but not longer than the program runs.
async fn until<T>(quit: &Quit, work: impl Future<Output = Result<T, Fault>>) -> Result<T, Fault> {
    let mut quit = quit.clone();
    tokio::select! {
        biased;
        _ = quit.wait_for(|quit| *quit) => Err(stopped()),
        done = work => done,
    }
}

fn size(path: &str) -> u64 {
    fs::metadata(files::exact(path)).map_or(0, |file| file.len())
}

/// Passes a file on piece by piece, until the program quits.
fn pour(from: &mut impl Read, to: &mut impl Write, quit: &Quit) -> Result<(), Fault> {
    let mut piece = vec![0; 1 << 20];
    loop {
        if *quit.borrow() {
            return Err(stopped());
        }
        match from.read(&mut piece)? {
            0 => return Ok(to.flush()?),
            read => to.write_all(&piece[..read])?,
        }
    }
}

fn digest(path: &str, quit: &Quit) -> Result<String, Fault> {
    let mut sum = Sha256::new();
    pour(&mut File::open(files::exact(path))?, &mut sum, quit)?;
    Ok(sum.finalize().iter().map(|byte| format!("{byte:02x}")).collect())
}

/// Asks for a file from one of its bytes on, wherever its address leads. The request names nobody.
async fn get(address: &str, from: u64) -> Result<Response<Incoming>, Fault> {
    let failed = |why: &dyn std::fmt::Display| Fault::unknown(format!("the model's server: {why}"));
    let client = Client::builder(TokioExecutor::new()).build::<_, Empty<Bytes>>(HttpsConnector::new());
    let mut address: Uri = address.parse().map_err(|error| failed(&error))?;
    for _ in 0..=MOST_REDIRECTS {
        // The bytes of the file as they are: nothing here would unpack them.
        let mut request = Request::get(address.clone()).header(ACCEPT, "*/*").header(ACCEPT_ENCODING, "identity");
        if from > 0 {
            request = request.header(RANGE, format!("bytes={from}-"));
        }
        let request = request.body(Empty::new()).map_err(|error| failed(&error))?;
        let reply = client.request(request).await.map_err(|error| failed(&error))?;
        let moved = matches!(reply.status().as_u16(), 301 | 302 | 303 | 307 | 308);
        let Some(place) = reply.headers().get(LOCATION).filter(|_| moved) else { return Ok(reply) };
        let place = place.to_str().map_err(|error| failed(&error))?;
        let same = address.clone().into_parts();
        let (Some(scheme), Some(host)) = (same.scheme, same.authority) else { return Err(failed(&"no address")) };
        let place = match place.strip_prefix('/') {
            Some(rest) if rest.starts_with('/') => format!("{scheme}:{place}"),
            Some(_) => format!("{scheme}://{host}{place}"),
            None => place.into(),
        };
        address = place.parse().map_err(|error| failed(&error))?;
    }
    Err(failed(&"too many redirects"))
}

/// Writes the pieces of a file as they come.
fn keep(path: PathBuf, goes_on: bool, mut pieces: mpsc::Receiver<Bytes>) -> Result<(), Fault> {
    let mut file = OpenOptions::new().create(true).write(true).append(goes_on).truncate(!goes_on).open(path)?;
    while let Some(piece) = pieces.blocking_recv() {
        file.write_all(&piece)?;
    }
    Ok(())
}

/// Goes on where the last download was cut off.
async fn download(
    address: &str,
    part: &str,
    whole: u64,
    quit: &Quit,
    silence: Duration,
    report: &mut impl FnMut(u64),
) -> Result<(), Fault> {
    let mut held = size(part);
    if held == whole {
        return Ok(());
    }
    if held > whole {
        held = 0;
    }
    let silent = |_| Fault::unknown("the model's server is silent");
    let mut late = Instant::now() + silence;
    let reply = until(quit, async { timeout_at(late, get(address, held)).await.map_err(silent)? }).await?;
    if !reply.status().is_success() {
        return Err(Fault::unknown(format!("the model's server: HTTP {}", reply.status().as_u16())));
    }
    // A server that knows no ranges sends the whole file again.
    if reply.status() != StatusCode::PARTIAL_CONTENT {
        held = 0;
    }
    let (pieces, received) = mpsc::channel(16);
    let (path, goes_on) = (files::exact(part), held > 0);
    let write = aside(move || keep(path, goes_on, received));
    let mut body = reply.into_body();
    let read = async move {
        while let Some(frame) = timeout_at(late, body.frame()).await.map_err(silent)? {
            let frame = frame.map_err(|error| Fault::unknown(format!("the model's server: {error}")))?;
            let Ok(piece) = frame.into_data() else { continue };
            late = Instant::now() + silence;
            held += piece.len() as u64;
            if held > whole {
                return Err(Fault::unknown("the model is too long"));
            }
            report(held);
            // Whoever writes says itself why it takes no more.
            if pieces.send(piece).await.is_err() {
                break;
            }
        }
        if held < whole { Err(Fault::unknown("the model was cut off")) } else { Ok(()) }
    };
    let (read, written) = tokio::join!(until(quit, read), write);
    written.and(read)
}

/// Where the model lies on this PC, once it is there. After `quit` the next call goes on from what was received.
pub async fn meaning_model(
    folder: &str,
    address: &str,
    file: &Packed,
    quit: &Quit,
    silence: Duration,
    mut report: impl FnMut(u64),
) -> Result<String, Fault> {
    // Only a checked file gets this name, and the name of a model never comes back with other content.
    let path = files::join(folder, file.name.strip_suffix(".zst").unwrap_or(&file.name));
    if size(&path) > 0 {
        return Ok(path);
    }
    let received = async {
        fs::create_dir_all(files::exact(folder))?;
        let part = files::join(folder, &format!("{}.part", file.name));
        let address = format!("{}/{}", address.trim_end_matches('/'), file.name);
        let mut again = false;
        loop {
            download(&address, &part, file.size, quit, silence, &mut report).await?;
            let (received, stop) = (part.clone(), quit.clone());
            if aside(move || digest(&received, &stop)).await? == file.sha256 {
                break;
            }
            fs::remove_file(files::exact(&part))?;
            if again {
                return Err(fault(DAMAGED));
            }
            again = true;
        }
        let (packed, whole, stop) = (files::exact(&part), files::exact(&path), quit.clone());
        let half = files::exact(&format!("{path}.new"));
        aside(move || {
            let mut packed_file = zstd::Decoder::new(File::open(&packed)?)?;
            pour(&mut packed_file, &mut File::create(&half)?, &stop)?;
            drop(packed_file);
            fs::rename(half, whole)?;
            Ok(fs::remove_file(packed)?)
        })
        .await
    };
    match received.await {
        Err(full) if full.is("ENOSPC") => Err(Fault { at: full.at, ..fault(NO_SPACE) }),
        Err(other) => Err(other),
        Ok(()) => Ok(path),
    }
}

#[cfg(test)]
mod tests;
