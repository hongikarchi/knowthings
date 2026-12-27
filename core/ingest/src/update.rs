use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Instant;

use anyhow::{Context, Result, bail, ensure};
use common::analyzer::Analyzer;
use common::layout::stable_id;
use ingest::{delta, extract, index, reuse, walk};
use parts::{ModelFile, make};
use rayon::prelude::*;
use rusqlite::{Connection, params};
use serde::Serialize;
use serde_json::{Value, json};

use super::{Settings, error, send};

/// Seconds for the word index and the publication after a usual update.
const PUBLISH: usize = 100;

#[cfg(windows)]
mod power {
    use anyhow::{Result, ensure};
    use windows_sys::Win32::System::Power::{ES_CONTINUOUS, ES_SYSTEM_REQUIRED, SetThreadExecutionState};

    pub struct Awake;

    pub fn keep_awake(dry: bool) -> Result<Option<Awake>> {
        if dry {
            return Ok(None);
        }
        // SAFETY: the dedicated update thread sets only its own idle sleep request.
        let previous = unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) };
        ensure!(previous != 0, "cannot prevent sleep");
        Ok(Some(Awake))
    }

    impl Drop for Awake {
        fn drop(&mut self) {
            // SAFETY: execute returns on the same thread, including on stop or error.
            unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
        }
    }

    #[test]
    fn only_live_updates_prevent_idle_sleep() -> Result<()> {
        // SAFETY: a continuous request returns the previous flags on this test thread.
        let set = |flags| unsafe { SetThreadExecutionState(flags) };
        assert!(keep_awake(true)?.is_none());
        assert_eq!(set(ES_CONTINUOUS), ES_CONTINUOUS);
        let live = keep_awake(false)?;
        let required = ES_CONTINUOUS | ES_SYSTEM_REQUIRED;
        assert_eq!(set(required), required);
        drop(live);
        assert_eq!(set(ES_CONTINUOUS), ES_CONTINUOUS);
        Ok(())
    }
}

#[derive(Serialize, Default)]
struct Run {
    state: &'static str,
    step: &'static str,
    files_done: usize,
    files_to_do: usize,
    seconds_left: usize,
    read: usize,
    partial: Vec<String>,
    failed: Vec<Value>,
}

pub struct Preview {
    folders: Vec<PathBuf>,
    scan: walk::Scan,
    day: String,
    finished: Instant,
}

struct Job<'a> {
    preview: Option<Preview>,
    id: &'a str,
    build: &'a Path,
    gate: &'a Mutex<bool>,
    started: Instant,
    day: String,
    run: Run,
}

pub fn run(
    id: &str,
    build: &Path,
    settings: Settings,
    dry: bool,
    gate: &Mutex<bool>,
    preview: Option<Preview>,
) -> Option<Preview> {
    let mut job = Job {
        preview,
        id,
        build,
        gate,
        started: Instant::now(),
        day: chrono::Local::now().date_naive().to_string(),
        run: Run::default(),
    };
    let outcome = job.execute(settings, dry);
    let mut closed = gate.lock().unwrap();
    let stopped = *closed && outcome.is_err();
    *closed = true;
    let result = match outcome {
        Ok(Some(plan)) => plan,
        outcome => {
            job.run.seconds_left = 0;
            job.run.state = if stopped {
                "stopped"
            } else if outcome.is_ok() {
                "done"
            } else {
                "failed"
            };
            let mut result = json!(job.run);
            if let Err(failure) = outcome
                && !stopped
            {
                let failure = failure.context("update failed");
                ingest::log_failure(job.run.step, &failure);
                let err = match failure.downcast_ref::<extract::Broken>() {
                    Some(broken) => json!({"code":"core_failed","message":format!(
                        "{} 읽는 프로그램이 작동하지 않아 멈췄습니다. 관리 프로그램 폴더를 다시 준비한 뒤 이어서 업데이트하세요.",
                        if broken.drawing { "도면을" } else { "문서를" }
                    )}),
                    None => error("core_failed"),
                };
                if job.run.step.is_empty() {
                    send(json!({"id":id,"error":err}));
                    return None;
                }
                result["error"] = err;
            }
            if job.run.step.is_empty() {
                result["step"] = json!("list");
            }
            result
        }
    };
    send(json!({"id":id,"op":"update_database","result":result}));
    job.preview
}

/// The meaning model as the readers download it. `harness small-model` makes it.
fn packed_model(build: &Path) -> Result<ModelFile> {
    let files = fs::read_dir(build.join("model"))?.map(|f| Ok(f?.path())).collect::<Result<Vec<_>>>()?;
    let packed: Vec<_> = files.iter().filter(|f| f.extension().is_some_and(|e| e == "zst")).collect();
    let [file] = packed[..] else { bail!("expected one packed model (.onnx.zst) in the model folder, found {}", packed.len()) };
    Ok(ModelFile::of(file)?)
}

impl Job<'_> {
    fn progress(&mut self, step: &'static str) {
        let run = &mut self.run;
        run.step = step;
        if step == "read" && run.files_done > 0 {
            run.seconds_left = (self.started.elapsed().as_secs_f64() * (run.files_to_do - run.files_done) as f64
                / run.files_done as f64)
                .ceil() as usize
                + run.read / 4
                + PUBLISH;
        }
        send(json!({"id":self.id,"op":"update_database","progress":run}));
    }

    fn execute(&mut self, settings: Settings, dry: bool) -> Result<Option<Value>> {
        #[cfg(windows)]
        let _awake = power::keep_awake(dry)?;
        let folders = &settings.archive_folders;
        if !dry {
            // Resolve junctions and existing ancestors before creating any output.
            for output in [self.build, settings.publish_folder.as_path()] {
                let output = std::path::absolute(output)?;
                let mut parent = output.as_path();
                while !parent.try_exists()? {
                    parent = parent.parent().ok_or_else(|| anyhow::anyhow!("missing output parent"))?;
                }
                let target = parent.canonicalize()?.to_string_lossy().to_lowercase();
                for folder in folders {
                    let source = folder.canonicalize()?.to_string_lossy().to_lowercase();
                    ensure!(!Path::new(&target).starts_with(source), "archive is read-only");
                }
            }
        }
        let cached =
            self.preview.take().filter(|p| !dry && &p.folders == folders && p.finished.elapsed().as_secs() < 600);
        let (mut scan, day) = match cached {
            Some(p) => (p.scan, p.day),
            None => (walk::scan(folders, self.gate)?, self.day.clone()),
        };
        let mut db = index::open(self.build, dry)?;
        walk::match_existing(&db, &mut scan)?;
        let plan = delta::compare(&db, &scan, dry, self.gate)?;
        eprintln!("listed {} in {:.2}s", scan.files.len(), self.started.elapsed().as_secs_f64());
        if dry {
            let result = plan.report();
            self.preview = Some(Preview { folders: settings.archive_folders, scan, day, finished: Instant::now() });
            return Ok(Some(result));
        }
        self.started = Instant::now();
        self.run =
            Run { state: "running", files_to_do: plan.count(), seconds_left: plan.minutes * 60, ..Run::default() };
        send(json!({"id":self.id,"op":"update_database","progress":plan.report()}));
        self.progress("list");
        let model = packed_model(self.build)?;
        let analyzer = Analyzer::load(&self.build.join("kiwi"))?;
        let tx = db.transaction()?;
        let new = walk::projects(&tx, &scan)?;
        eprintln!("new projects without cards: {new}");
        for path in plan.adopt {
            ensure!(!*self.gate.lock().unwrap(), "stopped");
            let e = &scan.files[&path];
            tx.prepare_cached("UPDATE file SET size_bytes=?,modified_at=? WHERE path=?")?
                .execute(params![e.size, e.modified, path])?;
        }
        let mut bits = index::Bits::default();
        let edits = plan.removed.len() + plan.moved.len();
        for path in plan.removed {
            ensure!(!*self.gate.lock().unwrap(), "stopped");
            index::remove(&tx, &path, &mut bits)?;
        }
        bits.save(&tx)?;
        for m in plan.moved {
            ensure!(!*self.gate.lock().unwrap(), "stopped");
            index::relocate(&tx, &m.from, &m.to, &scan.files[&m.to], &analyzer)?;
        }
        tx.commit()?;
        self.run.files_done += edits;
        self.progress("read");
        let paths: Vec<_> = plan.added.into_iter().chain(plan.changed).chain(plan.retry).collect();
        reuse::open(&mut db)?;
        let known = reuse::Known::load(&db, &scan, &paths)?;
        // What could repeat another file to read comes after it.
        let mut seen = HashSet::new();
        let (first, later): (Vec<_>, Vec<_>) =
            paths.into_iter().partition(|path| seen.insert(reuse::key(path, &scan.files[path])));
        let script =
            std::env::var_os("KNOWTHINGS_EXTRACT").map(PathBuf::from).unwrap_or_else(|| "extract/src/main.ts".into());
        let mut batch = Vec::new();
        let mut bytes = 0;
        let t = Instant::now();
        let mut next = db.query_row("SELECT coalesce(max(passage_id),0)+1 FROM passage", [], |r| r.get(0))?;
        let mut copies = 0;
        for paths in [first, later] {
            extract::run(&scan, paths, &script, self.gate, &known, |path, mut out| {
                if let Some(hash) = &out.hash {
                    let (extension, _) = reuse::key(&path, &scan.files[&path]);
                    out = reuse::by_content(&db, &extension, hash)?.context("no text for a known content")?;
                    copies += 1;
                }
                bytes += out.documents.iter().map(|d| d.text.len()).sum::<usize>();
                batch.push((path, out));
                if batch.len() >= 64 || bytes >= 4_000_000 {
                    self.batch(&mut db, &scan, &analyzer, &known, std::mem::take(&mut batch), &mut next)?;
                    eprintln!("read {} files, {copies} of them copies", self.run.read);
                    bytes = 0;
                }
                Ok(())
            })?;
            self.batch(&mut db, &scan, &analyzer, &known, std::mem::take(&mut batch), &mut next)?;
            bytes = 0;
        }
        eprintln!("copies: {copies}");
        eprintln!("read and indexed {} in {:.2}s", self.run.read, t.elapsed().as_secs_f64());
        let missing = index::without_vector(&db)?;
        self.run.seconds_left = missing / 65 + PUBLISH;
        self.progress("index");
        index::groups(&mut db, self.gate)?;
        let start = Instant::now();
        index::vectors(&mut db, self.build, self.gate, |n| {
            self.run.seconds_left =
                (start.elapsed().as_secs_f64() * missing.saturating_sub(n) as f64 / n as f64) as usize + PUBLISH;
            self.progress("index")
        })?;
        index::finish(&mut db, &scan.root, &day, &analyzer)?;
        drop(db);
        self.run.seconds_left = PUBLISH;
        self.progress("publish");
        let database = self.build.join("working.sqlite");
        let report = make::publish(&database, &settings.publish_folder, &model, &make::Settings::default(), self.gate)?;
        eprintln!("published {report:?}");
        Ok(None)
    }

    fn batch(
        &mut self,
        db: &mut Connection,
        scan: &walk::Scan,
        analyzer: &Analyzer,
        known: &reuse::Known,
        batch: Vec<(String, extract::Output)>,
        next: &mut i64,
    ) -> Result<()> {
        let prepared = batch
            .into_par_iter()
            .map(|(path, mut out)| {
                ensure!(!*self.gate.lock().unwrap(), "stopped");
                let copy = out.hash.is_some();
                let whole = out.whole();
                let prepared = (|| -> Result<_> {
                    let docs = index::prepare(analyzer, &path, &scan.files[&path], &mut out).context("analyse text")?;
                    let hash = match out.hash.take() {
                        None if !docs.is_empty() => {
                            Some(delta::digest(&scan.original(&path), self.gate).context("fingerprint file")?)
                        }
                        hash => hash,
                    };
                    // A file saved between its reading and its hash would pass a text on under the wrong content.
                    let whole = whole && (copy || scan.unchanged(&path));
                    Ok((docs, hash, whole))
                })();
                let (docs, hash, whole) = match prepared {
                    Ok(value) => value,
                    Err(err) => {
                        ensure!(!*self.gate.lock().unwrap(), "stopped");
                        ingest::log_failure("read", &err.context(path.clone()));
                        out = extract::Output::failed();
                        (vec![], None, false)
                    }
                };
                ensure!(out.reason.as_deref() != Some("error") || scan.answers(&path), "archive folder unavailable");
                Ok((path, out, docs, hash, whole))
            })
            .collect::<Result<Vec<_>>>()?;
        let tx = db.transaction()?;
        let mut bits = index::Bits::default();
        let mut committed = Vec::with_capacity(prepared.len());
        for (path, out, docs, hash, whole) in prepared {
            ensure!(!*self.gate.lock().unwrap(), "stopped");
            let e = &scan.files[&path];
            let file = stable_id(&path);
            let again: bool = out.reason.as_deref() == Some("error")
                && tx
                    .prepare_cached("SELECT EXISTS(SELECT 1 FROM file WHERE file_id=? AND reason='error' AND size_bytes=? AND modified_at=?)")?
                    .query_row(params![file, e.size, e.modified], |r| r.get(0))?;
            index::remove(&tx, &path, &mut bits)?;
            let whole = hash.clone().filter(|_| whole);
            index::insert(&tx, &path, e, &out, docs, hash, next).with_context(|| path.clone())?;
            reuse::note(&tx, file, whole.as_deref())?;
            if again {
                // No hash: the second failure in a row, not to be read again (delta.rs).
                tx.execute("INSERT INTO local.fingerprint VALUES(?,NULL)", [file])?;
            }
            committed.push((path, out, whole));
        }
        bits.save(&tx)?;
        tx.commit()?;
        for (path, out, whole) in committed {
            if let Some(hash) = whole {
                known.add(reuse::key(&path, &scan.files[&path]), hash);
            }
            self.run.files_done += 1;
            if let Some(why) = out.reason {
                if matches!(why.as_str(), "error" | "empty" | "too_large") {
                    self.run.failed.push(json!({"path":path,"why":why}));
                }
            } else {
                if out.partial {
                    self.run.partial.push(path);
                }
                self.run.read += 1;
            }
        }
        self.progress("read");
        Ok(())
    }
}
