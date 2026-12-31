//! `keeper.exe`: the address of the keeper, on the one PC that updates the office's data.

use std::env;
use std::process::ExitCode;
use std::rc::Rc;
use std::time::Duration;

use futures_util::FutureExt;
use knowthings_server::keeper::api::Keeper;
use knowthings_server::shared::core::Program;
use knowthings_server::shared::fault::Fault;
use knowthings_server::shared::http::{Handler, Server, origin};
use knowthings_server::shared::process::command;
use knowthings_server::shared::work::{later, run};
use knowthings_server::shared::{contracts, files, place};
use tokio::signal::ctrl_c;
use tokio::sync::watch;

const HOUR: Duration = Duration::from_secs(3600);

const CORE: (&str, &str) = ("core.schema.json", include_str!("../../../contracts/core.schema.json"));
const ADMIN: (&str, &str) = ("admin.openapi.json", include_str!("../../../contracts/admin.openapi.json"));

fn main() -> ExitCode {
    let root = place::root();
    // SAFETY: nothing else runs yet.
    unsafe { place::read_environment(&root) };
    let home = place::home("keeper");
    let build = env::var("KNOWTHINGS_BUILD").unwrap_or_default();
    if build.is_empty() {
        eprintln!("KNOWTHINGS_BUILD에 관리 프로그램의 작업 폴더를 지정해 주세요.");
        return ExitCode::FAILURE;
    }
    // The core's programs read these.
    // SAFETY: nothing else runs yet.
    unsafe {
        env::set_var("KNOWTHINGS_HOME", &home);
        if env::var_os("KNOWTHINGS_EXTRACT").is_none() {
            env::set_var("KNOWTHINGS_EXTRACT", files::join(&root, "extract/src/main.ts"));
        }
    }
    contracts::load(&[CORE, ADMIN]);
    match run(serve(&root, &home, &files::resolve(&build))) {
        Ok(()) => ExitCode::SUCCESS,
        Err(fault) => {
            eprintln!("{}", fault.message);
            ExitCode::FAILURE
        }
    }
}

fn every_hour(keeper: Rc<Keeper>) {
    later(HOUR, move || {
        keeper.sync();
        every_hour(keeper);
    });
}

async fn serve(root: &str, home: &str, build: &str) -> Result<(), Fault> {
    let program = |name: &str, folder: Option<&str>| {
        let path = files::join(root, &format!("core/target-gpu/release/{name}"));
        let folder = folder.map(str::to_owned);
        Program::new(move || {
            let mut command = command(&path);
            command.args(&folder);
            command
        })
    };
    let ingest = program("ingest.exe", Some(build));
    let search = program("search.exe", None);
    let drive = build.to_owned();
    let free = Box::new(move || files::free_space(&drive));
    let keeper = Keeper::new(home, &files::join(build, "model"), ingest.call(), search.call(), free)?;
    let handle: Handler = {
        let (ingest, search, keeper) = (ingest.clone(), search.clone(), keeper.clone());
        Rc::new(move |op, input, _| {
            let configured = ingest.ready(|| keeper.configure());
            let opened = search.ready(|| keeper.open());
            let keeper = keeper.clone();
            async move {
                tokio::try_join!(configured, opened)?;
                keeper.handle(op, input).await
            }
            .boxed_local()
        })
    };
    let origin = origin(contracts::file("admin.openapi.json"));
    let page = files::join(root, "web/dist/keeper");
    let server = Server::new("admin.openapi.json", origin, page, "/keeper.html", handle, None);
    let (close, closed) = watch::channel(false);
    server.clone().listen(closed).await?;
    keeper.sync();
    println!("{}", server.origin());
    every_hour(keeper);
    let _ = ctrl_c().await;
    close.send_replace(true);
    ingest.close();
    search.close();
    Ok(())
}
