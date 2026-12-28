//! Each worker keeps its JSON-lines command open. Back pressure bounds unindexed text.
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::mpsc::{RecvTimeoutError, SyncSender, sync_channel};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use anyhow::{Context, Result, anyhow, ensure};
use common::layout::stable_id;
use serde::Deserialize;
use serde_json::json;

use crate::reuse::Known;
use crate::walk::extension;

// An explicit stop must reach the parsers' children too, even while a
// worker is blocked reading a response. Each supervisor owns a separate tree.
#[cfg(windows)]
mod processes {
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use std::process::Child;
    use windows_sys::Win32::System::JobObjects::{AssignProcessToJobObject, CreateJobObjectW, TerminateJobObject};

    pub fn new() -> std::io::Result<OwnedHandle> {
        // SAFETY: default attributes, unnamed job. Only the returned owner closes it.
        let handle = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if handle.is_null() {
            return Err(std::io::Error::last_os_error());
        }
        Ok(unsafe { OwnedHandle::from_raw_handle(handle) })
    }

    pub fn add(job: &OwnedHandle, child: &Child) -> std::io::Result<()> {
        // SAFETY: both handles remain borrowed for the duration of the call.
        if unsafe { AssignProcessToJobObject(job.as_raw_handle(), child.as_raw_handle()) } == 0 {
            return Err(std::io::Error::last_os_error());
        }
        Ok(())
    }

    pub fn stop(job: &OwnedHandle) {
        // SAFETY: this unnamed job contains only this worker's extractor tree.
        unsafe {
            TerminateJobObject(job.as_raw_handle(), 1);
        }
    }
}

#[derive(Deserialize)]
pub struct Output {
    id: i64,
    state: String,
    pub reason: Option<String>,
    pub date: Option<String>,
    pub documents: Vec<Document>,
    #[serde(skip)]
    pub partial: bool,
    /// Set when a file with this content was read before (reuse.rs).
    #[serde(skip)]
    pub hash: Option<Vec<u8>>,
}

#[derive(Deserialize)]
pub struct Document {
    pub name: Option<String>,
    pub kind: String,
    pub text: String,
    pub pages: Option<i64>,
    pub(crate) flags: Vec<String>,
}

impl Output {
    pub fn failed() -> Self {
        Self {
            id: 0,
            state: "not_read".into(),
            reason: Some("error".into()),
            date: None,
            documents: vec![],
            partial: false,
            hash: None,
        }
    }

    pub(crate) fn copy(hash: Vec<u8>, date: Option<String>, documents: Vec<Document>) -> Self {
        Self { state: "read".into(), reason: None, date, documents, hash: Some(hash), ..Self::failed() }
    }

    /// Whether another file with the same content can take over this reading.
    pub fn whole(&self) -> bool {
        self.reason.is_none()
            && !self.partial
            && !self
                .documents
                .iter()
                .flat_map(|d| &d.flags)
                .any(|s| matches!(s.as_str(), "attachment_error" | "ocr_failed"))
    }
}

// Keep the kill handle separate from blocking pipe I/O.
struct Process {
    child: Child,
    #[cfg(windows)]
    job: std::os::windows::io::OwnedHandle,
    deadline: Option<Instant>,
}

impl Process {
    fn kill(&mut self) {
        #[cfg(windows)]
        processes::stop(&self.job);
        let _ = self.child.kill();
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        self.kill();
        let _ = self.child.wait();
    }
}

/// The extractor itself does not work, so the files it failed on are not to blame.
#[derive(Debug)]
pub struct Broken {
    pub drawing: bool,
}

impl std::fmt::Display for Broken {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(f, "the {} extractor does not work", if self.drawing { "drawing" } else { "document" })
    }
}

// At most, of each kind.
const EXTRACTORS: usize = 4;
const SILENT_IN_A_ROW: usize = 20;
// What one extractor can grow to while it recognizes text.
const EXTRACTOR_MEMORY: u64 = 2 << 30;

static LIMITS: LazyLock<serde_json::Value> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../../contracts/extract-limits.json")).unwrap());

fn limit(name: &str) -> u64 {
    LIMITS[name].as_u64().unwrap()
}

/// The memory limit the drawing extractor gives a drawing of this size (Drawing.cs).
fn drawing_memory(size: u64) -> u64 {
    (limit("drawingMemoryBytes") + limit("drawingMemoryPerByte") * size).min(limit("drawingMemoryMaxBytes"))
}

fn free_memory() -> u64 {
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
        let mut status = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
        // SAFETY: the length is set and the call only fills this struct.
        if unsafe { GlobalMemoryStatusEx(&mut status) } != 0 {
            return status.ullAvailPhys;
        }
    }
    u64::MAX
}

struct Worker<'a> {
    slot: &'a Mutex<Option<Process>>,
    timeout: Duration,
    stdin: ChildStdin,
    lines: BufReader<ChildStdout>,
}

impl<'a> Worker<'a> {
    fn start(command: &mut Command, slot: &'a Mutex<Option<Process>>, timeout: Duration) -> Result<Self> {
        #[cfg(windows)]
        let job = processes::new()?;
        let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
        let stdin = child.stdin.take().unwrap();
        let lines = BufReader::new(child.stdout.take().unwrap());
        let process = Process {
            child,
            #[cfg(windows)]
            job,
            deadline: None,
        };
        #[cfg(windows)]
        processes::add(&process.job, &process.child)?;
        *slot.lock().unwrap() = Some(process);
        Ok(Self { slot, timeout, stdin, lines })
    }

    // Both extractors start their parser for an empty drawing, then answer "empty".
    fn check(&mut self, probe: &Path) -> Result<()> {
        ensure!(self.read(probe, 0)?.reason.as_deref() == Some("empty"), "extractor failed on an empty file");
        Ok(())
    }

    fn read(&mut self, path: &Path, id: i64) -> Result<Output> {
        let deadline = Instant::now() + self.timeout;
        self.slot.lock().unwrap().as_mut().unwrap().deadline = Some(deadline);
        let result = self.request(path, id);
        self.slot.lock().unwrap().as_mut().unwrap().deadline = None;
        result.map_err(|err| if Instant::now() >= deadline { err.context("extractor timeout") } else { err })
    }

    fn request(&mut self, path: &Path, id: i64) -> Result<Output> {
        let stdin = &mut self.stdin;
        // Node also ends a line at these two characters, which a file name may hold.
        let line = json!({"path":path,"id":id}).to_string().replace('\u{2028}', r"\u2028").replace('\u{2029}', r"\u2029");
        writeln!(stdin, "{line}")?;
        stdin.flush()?;
        let mut line = String::new();
        ensure!(self.lines.read_line(&mut line)? != 0, "extractor closed stdout");
        let mut out: Output = serde_json::from_str(&line).context("invalid extractor JSON")?;
        ensure!(
            out.id == id
                && match out.state.as_str() {
                    "read" => out.reason.is_none() && !out.documents.is_empty(),
                    "not_read" => matches!(out.reason.as_deref(), Some("error" | "empty" | "too_large" | "model" |
                        "photograph" | "render" | "duplicate" | "no_reader")) && out.documents.is_empty(),
                    _ => false,
                },
            "invalid extractor result"
        );
        let count = out.documents.len();
        out.documents.retain(|d| !d.flags.iter().any(|s| s == "broken_korean") && !d.text.trim().is_empty());
        let mut parts = std::collections::HashSet::new();
        if !out.documents.iter().all(|doc| parts.insert(&doc.name)) {
            return Ok(Output::failed()); // a valid reply, so the fault is the file's
        }
        out.partial = !out.documents.is_empty()
            && (count != out.documents.len() || out.documents.iter().any(|d| d.flags.iter().any(|s| s == "partial")));
        if out.reason.is_none() && out.documents.is_empty() {
            out.reason = Some("error".into());
        }
        Ok(out)
    }
}

/// The files one kind of extractor still has to read, and the processes that read them.
struct Pool {
    drawing: bool,
    jobs: Mutex<std::vec::IntoIter<String>>,
    slots: [Mutex<Option<Process>>; EXTRACTORS],
    /// The limit of the drawing each extractor took last. It can hold that much until it ends or
    /// takes the next.
    memory: Mutex<[u64; EXTRACTORS]>,
}

impl Pool {
    fn new(drawing: bool, paths: Vec<String>) -> Self {
        Self {
            drawing,
            jobs: Mutex::new(paths.into_iter()),
            slots: std::array::from_fn(|_| Mutex::new(None)),
            memory: Mutex::default(),
        }
    }

    /// Takes the next file for the `n`th extractor. None when none is left or when the next is a
    /// drawing that does not fit beside the others yet. It stays first, so no later one overtakes it.
    fn next(&self, n: usize, scan: &crate::walk::Scan) -> Option<String> {
        let mut jobs = self.jobs.lock().unwrap();
        if self.drawing {
            let total = limit("drawingMemoryTotalBytes");
            let own = drawing_memory(scan.files[jobs.as_slice().first()?].size).min(total);
            let mut memory = self.memory.lock().unwrap();
            if memory.iter().sum::<u64>() - memory[n] + own > total {
                return None;
            }
            memory[n] = own;
        }
        jobs.next()
    }

    /// Ends the `n`th extractor and gives its memory back.
    fn end(&self, n: usize) {
        self.slots[n].lock().unwrap().take();
        self.memory.lock().unwrap()[n] = 0;
    }

    fn command(&self, script: &Path) -> Result<Command> {
        // Tests stand in for both kinds with one script.
        if self.drawing && !cfg!(test) {
            let program = std::env::var_os("EXTRACT_DWG").map(PathBuf::from).unwrap_or_else(|| "ExtractDwg.exe".into());
            return Ok(Command::new(program));
        }
        ensure!(script.is_file(), "missing document extractor");
        let mut node = Command::new("node");
        node.arg(script);
        Ok(node)
    }
}

/// What all workers of one run share.
struct Shared<'a> {
    scan: &'a crate::walk::Scan,
    script: &'a Path,
    gate: &'a Mutex<bool>,
    known: &'a Known,
    timeout: Duration,
    free: fn() -> u64,
    probe: &'a Path,
}

/// A file with its kind and its reading, which is missing when the extractor gave no valid reply.
type Reading = (String, bool, Option<Output>);

impl Shared<'_> {
    /// Reads files of one kind with one extractor, the `n`th of that kind, until none is left.
    fn work(&self, pool: &Pool, n: usize, send: SyncSender<Result<Reading>>) {
        let mut worker = None;
        while !*self.gate.lock().unwrap() {
            let short = self.short_of_memory(n, worker.is_some());
            let Some(path) = (if short { None } else { pool.next(n, self.scan) }) else {
                worker = None;
                pool.end(n);
                if pool.jobs.lock().unwrap().len() == 0 {
                    break;
                }
                std::thread::sleep(Duration::from_millis(200));
                continue;
            };
            let out = match self.known.content(self.scan, &path, self.gate) {
                Some(hash) => Ok(Some(Output::copy(hash, None, vec![]))),
                None => self.read(pool, n, &mut worker, &path),
            };
            let failed = out.is_err();
            if send.send(out.map(|out| (path, pool.drawing, out))).is_err() || failed {
                break;
            }
        }
        pool.end(n);
    }

    /// The first of each kind always runs. The others leave memory for the rest of the PC.
    fn short_of_memory(&self, n: usize, running: bool) -> bool {
        let spare = if running { 1 } else { n as u64 + 2 };
        n > 0 && (self.free)() < spare * EXTRACTOR_MEMORY
    }

    fn start<'s>(&self, pool: &Pool, slot: &'s Mutex<Option<Process>>) -> Result<Worker<'s>> {
        let start = || {
            let mut worker = Worker::start(&mut pool.command(self.script)?, slot, self.timeout)?;
            ensure!(!*self.gate.lock().unwrap(), "stopped");
            worker.check(self.probe)?;
            Ok(worker)
        };
        // A PC short of memory can fail one start of an extractor that works.
        start().or_else(|_| start()).or_else(|_| start()).context(Broken { drawing: pool.drawing })
    }

    /// Without a valid reply the result is none, and a new worker is ready for the next file.
    fn read<'s>(
        &self,
        pool: &'s Pool,
        n: usize,
        worker: &mut Option<Worker<'s>>,
        path: &str,
    ) -> Result<Option<Output>> {
        let slot = &pool.slots[n];
        if worker.is_none() {
            *worker = Some(self.start(pool, slot)?);
        }
        let reader = worker.as_mut().unwrap();
        let reply = reader.read(&self.scan.original(path), stable_id(path)).and_then(|out| {
            // The supervisor can outlive a parser that no longer starts.
            if out.reason.as_deref() == Some("error") {
                reader.check(self.probe)?;
            }
            Ok(out)
        });
        match reply {
            Ok(out) => Ok(Some(out)),
            Err(err) => {
                pool.end(n);
                ensure!(!*self.gate.lock().unwrap(), "stopped");
                crate::log_failure("extract", &err.context(path.to_owned()));
                *worker = Some(self.start(pool, slot)?);
                Ok(None)
            }
        }
    }
}

/// Kills the processes that `which` picks. A worker sees it as a missing reply.
fn kill(pools: &[Pool], which: impl Fn(&Process) -> bool) {
    for slot in pools.iter().flat_map(|pool| &pool.slots) {
        if let Some(p) = slot.lock().unwrap().as_mut()
            && which(p)
        {
            p.kill();
        }
    }
}

/// Passes a reading on. Files without a reply wait in `silent` until another file shows that the
/// extractor works.
fn settle(
    (path, drawing, out): Reading,
    silent: &mut Vec<String>,
    accept: &mut impl FnMut(String, Output) -> Result<()>,
) -> Result<()> {
    let Some(out) = out else {
        silent.push(path);
        ensure!(
            silent.len() < SILENT_IN_A_ROW,
            anyhow!("no reply for {SILENT_IN_A_ROW} files in a row").context(Broken { drawing })
        );
        return Ok(());
    };
    // A copy says nothing about the extractor.
    if out.hash.is_none() {
        silent.drain(..).try_for_each(|path| accept(path, Output::failed()))?;
    }
    accept(path, out)
}

pub fn run(
    scan: &crate::walk::Scan,
    paths: Vec<String>,
    script: &Path,
    gate: &Mutex<bool>,
    known: &Known,
    accept: impl FnMut(String, Output) -> Result<()>,
) -> Result<()> {
    // Allow the parser to return partial results at its own deadline.
    let timeout = Duration::from_millis(limit("totalMs") + limit("idleMs"));
    run_workers(scan, paths, script, gate, known, timeout, free_memory, accept)
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn run_workers(
    scan: &crate::walk::Scan,
    paths: Vec<String>,
    script: &Path,
    gate: &Mutex<bool>,
    known: &Known,
    timeout: Duration,
    free: fn() -> u64,
    mut accept: impl FnMut(String, Output) -> Result<()>,
) -> Result<()> {
    let (drawings, others): (Vec<_>, Vec<_>) = paths.into_iter().partition(|p| extension(Path::new(p)) == "dwg");
    let pools = [Pool::new(true, drawings), Pool::new(false, others)];
    // Close it. The drawing extractor shares a file for reading only.
    let probe = tempfile::Builder::new().suffix(".dwg").tempfile()?.into_temp_path();
    let shared = Shared { scan, script, gate, known, timeout, free, probe: &probe };
    std::thread::scope(|scope| {
        let (send, recv) = sync_channel(8);
        for pool in &pools {
            for n in 0..EXTRACTORS {
                let (shared, send) = (&shared, send.clone());
                scope.spawn(move || shared.work(pool, n, send));
            }
        }
        drop(send);
        let mut silent = [Vec::new(), Vec::new()];
        loop {
            kill(&pools, |p| p.deadline.is_some_and(|at| Instant::now() >= at));
            let result = match recv.recv_timeout(Duration::from_millis(200)) {
                _ if *gate.lock().unwrap() => Err(anyhow!("stopped")),
                Ok(reading) => reading.and_then(|r| {
                    let silent = &mut silent[r.1 as usize];
                    settle(r, silent, &mut accept)
                }),
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => {
                    return silent.into_iter().flatten().try_for_each(|path| accept(path, Output::failed()));
                }
            };
            if result.is_err() {
                for pool in &pools {
                    *pool.jobs.lock().unwrap() = Vec::new().into_iter();
                }
                kill(&pools, |_| true);
                return result;
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_broken_reply_crash_or_hang_only_fails_its_file() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        std::fs::create_dir(&archive)?;
        let script = dir.path().join("test.mjs");
        std::fs::write(&script, r#"
            import {createInterface} from 'node:readline';
            for await (const line of createInterface({input:process.stdin})) {
              const {id,path}=JSON.parse(line);
              if (path.endsWith('.dwg')) {
                console.log(JSON.stringify({id,state:'not_read',reason:'empty',documents:[]}));
                continue;
              }
              if (path.endsWith('crash')) process.exit(1);
              if (path.endsWith('hang')) await new Promise(resolve=>setTimeout(resolve,60000));
              const text=path.endsWith('invalid') ? '\ud800' : 'ok';
              const documents=[{kind:'txt',text,flags:[]}];
              console.log(JSON.stringify({id,state:'read',documents}));
            }
        "#)?;
        let gate = Mutex::new(false);
        let scan = crate::walk::scan(&[archive], &gate)?;
        let paths = ["hang","crash","invalid","hang","ok","good","end","last"]
            .map(|name| format!("archive/{name}")).to_vec();
        let mut done = 0;
        run_workers(&scan, paths, &script, &gate, &Known::default(), Duration::from_secs(5), || u64::MAX, |path, out| {
            let bad = ["hang","crash","invalid"].iter().any(|s| path.ends_with(s));
            assert_eq!(out.reason.as_deref(), bad.then_some("error"));
            done += 1;
            Ok(())
        })?;
        assert_eq!(done, 8);
        Ok(())
    }

    #[test]
    fn odd_names_only_concern_their_file() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        std::fs::create_dir(&archive)?;
        let script = dir.path().join("test.mjs");
        std::fs::write(&script, r#"
            import {createInterface} from 'node:readline';
            for await (const line of createInterface({input:process.stdin})) {
              const {id,path}=JSON.parse(line);
              const part={name:'1',kind:'sheet',text:path,flags:[]};
              console.log(JSON.stringify(path.endsWith('.dwg') ? {id,state:'not_read',reason:'empty',documents:[]}
                : {id,state:'read',documents:path.endsWith('twice') ? [part,part] : [part]}));
            }
        "#)?;
        let gate = Mutex::new(false);
        let scan = crate::walk::scan(&[archive], &gate)?;
        for (name, reason) in [("twice", Some("error")), ("a\u{2028}b\u{2029}c", None)] {
            let paths = (0..=SILENT_IN_A_ROW).map(|n| format!("archive/{n}{name}")).collect();
            let mut done = 0;
            run_workers(&scan, paths, &script, &gate, &Known::default(), Duration::from_secs(30), || u64::MAX, |path, out| {
                assert_eq!(out.reason.as_deref(), reason);
                assert!(out.documents.iter().all(|d| d.text.ends_with(path.strip_prefix("archive/").unwrap())));
                done += 1;
                Ok(())
            })?;
            assert_eq!(done, SILENT_IN_A_ROW + 1);
        }
        Ok(())
    }

    #[test]
    fn a_broken_extractor_stops_without_blaming_files() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        std::fs::create_dir(&archive)?;
        let gate = Mutex::new(false);
        let scan = crate::walk::scan(&[archive], &gate)?;
        let script = dir.path().join("test.mjs");
        let run = |body: &str, files: usize| -> Result<(usize, Result<()>)> {
            std::fs::write(&script, format!(r#"
                import {{createInterface}} from 'node:readline';
                const reply=(id,reason)=>console.log(JSON.stringify({{id,state:'not_read',reason,documents:[]}}));
                for await (const line of createInterface({{input:process.stdin}})) {{
                  const {{id,path}}=JSON.parse(line);
                  const probe=path.endsWith('.dwg');
                  {body}
                }}
            "#))?;
            let paths = (0..files).map(|n| format!("archive/{n}")).collect();
            let mut seen = 0;
            let result = run_workers(&scan, paths, &script, &gate, &Known::default(), Duration::from_secs(30), || u64::MAX, |_, _| {
                seen += 1;
                Ok(())
            });
            Ok((seen, result))
        };
        for (body, files) in [
            ("process.exit(1);", 1),
            // The supervisor still answers, but its parser never starts.
            ("reply(id,'error');", 1),
            ("if (probe) reply(id,'empty'); else process.exit(1);", SILENT_IN_A_ROW),
        ] {
            let (seen, result) = run(body, files)?;
            assert_eq!(seen, 0, "{body}");
            assert!(!result.unwrap_err().downcast_ref::<Broken>().unwrap().drawing);
        }
        let second = "const fs=process.getBuiltinModule('fs'), flag=import.meta.filename+'.flag';
            if (!fs.existsSync(flag)) { fs.writeFileSync(flag,''); process.exit(1); }
            reply(id,'empty');";
        let (seen, result) = run(second, 1)?;
        result?;
        assert_eq!(seen, 1);
        let (seen, result) = run("if (probe) reply(id,'empty'); else process.exit(1);", 3)?;
        result?;
        assert_eq!(seen, 3);
        let (seen, result) = run("reply(id,probe ? 'empty' : 'error');", 2 * SILENT_IN_A_ROW)?;
        result?;
        assert_eq!(seen, 2 * SILENT_IN_A_ROW);
        Ok(())
    }

    // One extractor at a time, so every step has one possible order.
    #[test]
    fn failures_timeouts_and_restarts_keep_their_order() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        std::fs::create_dir(&archive)?;
        let script = dir.path().join("test.mjs");
        std::fs::write(&script, r#"
            import {createInterface} from 'node:readline';
            import {appendFileSync,existsSync,writeFileSync} from 'node:fs';
            const at=name=>import.meta.dirname+'/'+name;
            const note=text=>appendFileSync(at('steps'),text+' ');
            note('start');
            if (existsSync(at('gone'))) process.exit(1);
            for await (const line of createInterface({input:process.stdin})) {
              const {id,path}=JSON.parse(line);
              const name=path.endsWith('.dwg') ? 'probe' : path.split(/[\\/]/).pop();
              note(name);
              const read=(text,flags=[])=>console.log(JSON.stringify({id,state:'read',documents:[{kind:'txt',text,flags}]}));
              const not=reason=>console.log(JSON.stringify({id,state:'not_read',reason,documents:[]}));
              if (name==='probe') not('empty');
              else if (name==='crash') process.exit(1);
              else if (name==='hang') await new Promise(resolve=>setTimeout(resolve,60000));
              else if (name==='invalid') console.log('no JSON');
              else if (name==='error' || name==='empty') not(name);
              else if (name==='partial' || name==='broken_korean') read(name,[name]);
              else if (name==='gone') { writeFileSync(at('gone'),''); process.exit(1); }
              else read(name);
            }
        "#)?;
        let scan = crate::walk::scan(&[archive], &Mutex::new(false))?;
        let run = |names: &str, timeout: u64, stop_at: &str| -> Result<(String, String, Result<()>)> {
            let _ = std::fs::remove_file(dir.path().join("steps"));
            let gate = Mutex::new(false);
            let paths = names.split(' ').map(|name| format!("archive/{name}")).collect();
            let mut seen = Vec::new();
            let result = run_workers(&scan, paths, &script, &gate, &Known::default(), Duration::from_secs(timeout), || 0, |path, out| {
                let name = path.strip_prefix("archive/").unwrap();
                *gate.lock().unwrap() = name == stop_at;
                seen.push(format!("{name}:{}{}", out.reason.as_deref().unwrap_or("read"), if out.partial { "+" } else { "" }));
                Ok(())
            });
            Ok((std::fs::read_to_string(dir.path().join("steps"))?.trim().to_owned(), seen.join(" "), result))
        };

        // A failed worker is replaced before the next file. An error is followed by a probe.
        let (steps, seen, result) = run("one crash two hang invalid error empty partial broken_korean crash", 5, "")?;
        result?;
        assert_eq!(steps, "start probe one crash start probe two hang start probe invalid start probe error probe empty partial \
            broken_korean probe crash start probe");
        assert_eq!(seen, "one:read crash:error two:read hang:error invalid:error error:error empty:empty partial:read+ \
            broken_korean:error crash:error");

        // The file being read when the update stops is not recorded.
        let (_, seen, result) = run("one hang two", 60, "one")?;
        assert_eq!(result.unwrap_err().to_string(), "stopped");
        assert_eq!(seen, "one:read");

        // Three starts, then the update stops without the files that got no reply.
        let (steps, seen, result) = run("one crash gone two", 5, "")?;
        assert!(!result.unwrap_err().downcast_ref::<Broken>().unwrap().drawing);
        assert_eq!(steps, "start probe one crash start probe gone start start start");
        assert_eq!(seen, "one:read");
        Ok(())
    }

    #[test]
    fn one_extractor_runs_when_memory_is_short() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        std::fs::create_dir(&archive)?;
        let script = dir.path().join("test.mjs");
        std::fs::write(&script, r#"
            import {createInterface} from 'node:readline';
            for await (const line of createInterface({input:process.stdin})) {
              const {id,path}=JSON.parse(line);
              const documents=[{kind:'txt',text:String(process.pid),flags:[]}];
              console.log(JSON.stringify(path.endsWith('.dwg')
                ? {id,state:'not_read',reason:'empty',documents:[]} : {id,state:'read',documents}));
            }
        "#)?;
        let gate = Mutex::new(false);
        let scan = crate::walk::scan(&[archive], &gate)?;
        let paths: Vec<_> = (0..8).map(|n| format!("archive/{n}")).collect();
        let mut readers = vec![];
        run_workers(&scan, paths.clone(), &script, &gate, &Known::default(), Duration::from_secs(30), || 0, |_, out| {
            readers.push(out.documents[0].text.clone());
            Ok(())
        })?;
        assert_eq!(readers.len(), 8);
        readers.dedup();
        assert_eq!(readers.len(), 1);
        // The waiting ones must not outlive a failed update.
        let failed = run_workers(&scan, paths, &script, &gate, &Known::default(), Duration::from_secs(30), || 0, |_, _| Err(anyhow!("full")));
        assert!(failed.is_err());
        Ok(())
    }

    // Notes "+" when a drawing starts and "-" when it ends. The number in its name says how many
    // must have started before it ends.
    const DRAWINGS: &str = r#"
        import {createInterface} from 'node:readline';
        import {appendFileSync,readFileSync} from 'node:fs';
        const steps=import.meta.dirname+'/steps';
        const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        for await (const line of createInterface({input:process.stdin})) {
          const {id,path}=JSON.parse(line);
          const reply=reason=>console.log(JSON.stringify({id,state:'not_read',reason,documents:[]}));
          if (id===0) { reply('empty'); continue; }
          const [,count,name]=path.match(/(\d+)([a-z]+)\.dwg$/);
          appendFileSync(steps,'+');
          do await sleep(200); while (readFileSync(steps,'utf8').split('+').length<=+count);
          appendFileSync(steps,'-');
          if (name==='crash') process.exit(1);
          if (name==='hang') await sleep(600000);
          reply(name==='error' ? 'error' : 'empty');
        }
    "#;

    /// Reads made-up drawings in this order. The large ones have a size of which no two fit the total.
    fn read_drawings(
        names: &[&str],
        large: &[&str],
        timeout: u64,
        gate: &Mutex<bool>,
        mut accept: impl FnMut(&str, Output),
    ) -> Result<(String, Result<()>)> {
        let dir = tempfile::tempdir()?;
        let archive = dir.path().join("archive");
        std::fs::create_dir(&archive)?;
        let script = dir.path().join("test.mjs");
        std::fs::write(&script, DRAWINGS)?;
        for name in names {
            std::fs::write(archive.join(format!("{name}.dwg")), "")?;
        }
        let mut scan = crate::walk::scan(&[archive], gate)?;
        for name in large {
            scan.files.get_mut(&format!("archive/{name}.dwg")).unwrap().size = 100 << 20;
        }
        let paths = names.iter().map(|name| format!("archive/{name}.dwg")).collect();
        let result = run_workers(&scan, paths, &script, gate, &Known::default(), Duration::from_secs(timeout), || u64::MAX, |path, out| {
            accept(path.strip_prefix("archive/").unwrap().strip_suffix(".dwg").unwrap(), out);
            Ok(())
        });
        Ok((std::fs::read_to_string(dir.path().join("steps"))?, result))
    }

    #[test]
    fn large_drawings_share_one_memory_total() -> Result<()> {
        // Every way a reading ends makes room for the next.
        let names = ["1first", "1crash", "1error", "1hang", "1last"];
        let mut seen = vec![];
        let (steps, result) = read_drawings(&names, &names, 5, &Mutex::new(false), |name, out| {
            seen.push(format!("{name}:{}", out.reason.unwrap()));
        })?;
        result?;
        assert_eq!(steps, "+-".repeat(names.len()));
        seen.sort();
        assert_eq!(seen, ["1crash:error", "1error:error", "1first:empty", "1hang:error", "1last:empty"]);
        Ok(())
    }

    #[test]
    fn small_drawings_run_together_and_a_stop_ends_the_wait() -> Result<()> {
        // None of the four ends before all have started.
        let mut seen = 0;
        let (_, result) = read_drawings(&["4a", "4b", "4c", "4d"], &[], 30, &Mutex::new(false), |_, out| {
            assert_eq!(out.reason.as_deref(), Some("empty"));
            seen += 1;
        })?;
        result?;
        assert_eq!(seen, 4);

        // The small one ends while the first is being read and the last waits for it.
        let gate = Mutex::new(false);
        let mut stopped = None;
        let (steps, result) = read_drawings(&["99first", "2small", "1last"], &["99first", "1last"], 600, &gate, |name, _| {
            assert_eq!(name, "2small");
            *gate.lock().unwrap() = true;
            stopped = Some(Instant::now());
        })?;
        assert_eq!(result.unwrap_err().to_string(), "stopped");
        assert!(stopped.unwrap().elapsed() < Duration::from_secs(30));
        assert_eq!(steps, "++-");
        Ok(())
    }
}
