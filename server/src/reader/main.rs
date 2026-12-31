//! `server.exe`: the address of 알것 on a staff PC.

use std::process::{ExitCode, Stdio};
use std::rc::Rc;
use std::time::Duration;

use futures_util::FutureExt;
use knowthings_server::reader::api::Reader;
use knowthings_server::reader::installed::{configure, say, window};
use knowthings_server::shared::core::Program;
use knowthings_server::shared::fault::Fault;
use knowthings_server::shared::http::{Export, Handler, Server, origin};
use knowthings_server::shared::process::command;
use knowthings_server::shared::work::{Shared, later, run};
use knowthings_server::shared::{contracts, files, place};
use tokio::signal::ctrl_c;
use tokio::sync::watch;
use tokio::task::spawn_local;

const HOUR: Duration = Duration::from_secs(3600);

/// The core's messages without those of the keeper (`build.rs`).
const CORE: (&str, &str) = ("core.schema.json", include_str!(concat!(env!("OUT_DIR"), "/core.schema.json")));

fn main() -> ExitCode {
    // SAFETY: nothing else runs yet.
    let root = unsafe { configure() };
    contracts::load(&[CORE]);
    match run(serve(root)) {
        Ok(()) => ExitCode::SUCCESS,
        Err(fault) => {
            eprintln!("{}", fault.message);
            ExitCode::FAILURE
        }
    }
}

/// Every hour the data and the logs are brought up to date.
fn every_hour(reader: Rc<Reader>, ready: Rc<dyn Fn() -> Shared<()>>) {
    later(HOUR, move || {
        every_hour(reader.clone(), ready.clone());
        spawn_local(async move {
            let _ = ready().await;
            reader.refresh();
        });
    });
}

async fn serve(root: String) -> Result<(), Fault> {
    let executable = files::join(&root, "core/target/release/search.exe");
    let core = Program::new(move || {
        let mut command = command(&executable);
        command.stderr(Stdio::null());
        command
    });
    let reader = Reader::new(&place::home("reader"), core.call())?;
    let ready: Rc<dyn Fn() -> Shared<()>> = {
        let (core, reader) = (core.clone(), reader.clone());
        Rc::new(move || core.ready(|| reader.restore()))
    };
    // What needs the data waits for it in the core.
    let (starting, handle) = (ready.clone(), reader.handler());
    let handle: Handler = Rc::new(move |op, input, progress| {
        drop(starting());
        handle(op, input, progress)
    });
    let report = reader.report.clone();
    let export: Export = Rc::new(move || {
        let report = report.clone();
        async move { report.export().await }.boxed_local()
    });
    let origin = origin(contracts::file("reader.openapi.json"));
    let page = files::join(&root, "web/dist/reader");
    let server = Server::new("reader.openapi.json", origin, page, "/index.html", handle, Some(export));

    let mut window = window();
    if let Some(lines) = &mut window {
        tokio::select! {
            line = lines.recv() => if line.is_none() { return Ok(()) },
            _ = ctrl_c() => return Ok(()),
        }
    }
    let (close, closed) = watch::channel(false);
    server.clone().listen(closed).await?;
    let restored = ready();
    say(server.origin());
    let (report, refreshing) = (reader.report.clone(), reader.clone());
    spawn_local(async move { report.start().await });
    spawn_local(async move {
        let _ = restored.await;
        refreshing.refresh();
    });
    every_hour(reader.clone(), ready);
    loop {
        let line = async {
            match &mut window {
                Some(lines) => lines.recv().await,
                None => std::future::pending().await,
            }
        };
        tokio::select! {
            line = line => match line {
                Some(()) => say(if reader.prepare_quit() { "ok" } else { "busy" }),
                None => break,
            },
            _ = ctrl_c() => break,
        }
    }
    close.send_replace(true);
    core.close();
    Ok(())
}
