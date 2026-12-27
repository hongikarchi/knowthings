use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::Mutex;

use anyhow::Result;
use common::layout::stable_id;
use ingest::{delta, extract, index, reuse, walk};
use parts::POINTER;
#[cfg(feature = "gpu")]
use parts::{pages::Catalogue, store::{Store, View}};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

const EXTRACT: &str = r#"
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
for await (const line of createInterface({input:process.stdin})) {
  const {id,path}=JSON.parse(line);
  const text=readFileSync(path,'utf8');
  const reason=text==='broken' ? 'error' : text ? null : 'empty';
  const flags=['partial','broken_korean','ocr_failed','ocr_low_confidence'].includes(text)?[text]:[];
  const documents=reason ? [] : [{name:null,kind:'txt',text,pages:null,flags}];
  console.log(JSON.stringify({id,state:reason?'not_read':'read',reason,date:null,documents}));
}"#;

fn scratch() -> Result<tempfile::TempDir> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.scratch");
    fs::create_dir_all(&root)?;
    Ok(tempfile::tempdir_in(root)?)
}

#[test]
fn changed_moved_removed_and_same_size_impostor() -> Result<()> {
    let dir = scratch()?;
    let archive = dir.path().join("archive");
    let script = dir.path().join("fake.mjs");
    fs::write(&script, EXTRACT)?;
    fs::create_dir(&archive)?;
    for name in ["one", "two", "three", "four", "broken", "partial", "broken_korean"] {
        fs::write(archive.join(name), name)?;
    }
    let gate = Mutex::new(false);
    let folders = std::slice::from_ref(&archive);
    let scan = walk::scan(folders, &gate)?;
    let db = index::open(dir.path(), false)?;
    let plan = delta::compare(&db, &scan, false, &gate)?;
    assert_eq!(plan.added.len(), 7);
    extract::run(&scan, plan.added, &script, &gate, &reuse::Known::default(), |path, out| {
        let e = &scan.files[&path];
        let id = stable_id(&path);
        assert_eq!(out.reason.is_some(), path.ends_with("broken") || path.ends_with("broken_korean"));
        assert_eq!(out.partial, path.ends_with("partial"));
        assert_eq!(out.documents.is_empty(), out.reason.is_some());
        db.execute(
            "INSERT INTO file(file_id,path,name,folder,extension,size_bytes,modified_at,state,reason)
         VALUES(?,?,'file','archive','',?,?,?,?)",
            params![id, path, e.size, e.modified, if out.reason.is_none() { "read" } else { "not_read" }, out.reason],
        )?;
        db.execute("INSERT INTO local.fingerprint VALUES(?,?)", params![id, delta::digest(&scan.root.join(path), &gate)?])?;
        Ok(())
    })?;
    let stopped = delta::digest(&archive.join("one"), &Mutex::new(true)).unwrap_err();
    assert_eq!(stopped.to_string(), "stopped");
    fs::rename(archive.join("one"), archive.join("moved"))?;
    fs::write(archive.join("two"), "longer")?;
    fs::remove_file(archive.join("three"))?;
    fs::write(archive.join("added"), "other")?;
    drop(db);
    let db = index::open(dir.path(), true)?;
    let scan = walk::scan(folders, &gate)?;
    let plan = delta::compare(&db, &scan, true, &gate)?;
    assert_eq!(plan.added, ["archive/added"]);
    assert_eq!(plan.changed, ["archive/two"]);
    assert_eq!(plan.moved.len(), 1);
    assert_eq!(plan.moved[0].from, "archive/one");
    assert_eq!(plan.moved[0].to, "archive/moved");
    assert_eq!(plan.removed.into_iter().collect::<Vec<_>>(), ["archive/three"]);
    Ok(())
}

#[test]
fn an_unchanged_error_is_read_once_more() -> Result<()> {
    let dir = scratch()?;
    let archive = dir.path().join("archive");
    fs::create_dir(&archive)?;
    let gate = Mutex::new(false);
    let db = index::open(dir.path(), false)?;
    let folders = std::slice::from_ref(&archive);
    for name in ["empty", "first", "second", "second_changed"] {
        fs::write(archive.join(name), name)?;
        let path = format!("archive/{name}");
        let id = stable_id(&path);
        let scan = walk::scan(folders, &gate)?;
        let e = &scan.files[&path];
        let reason = if name == "empty" { "empty" } else { "error" };
        db.execute(
            "INSERT INTO file(file_id,path,name,folder,extension,size_bytes,modified_at,state,reason)
             VALUES(?,?,?,'archive','',?,?,'not_read',?)",
            params![id, path, name, e.size, e.modified, reason],
        )?;
        if name.starts_with("second") {
            db.execute("INSERT INTO local.fingerprint VALUES(?,NULL)", [id])?;
        }
    }
    fs::write(archive.join("second_changed"), "now longer than before")?;
    let plan = delta::compare(&db, &walk::scan(folders, &gate)?, true, &gate)?;
    assert_eq!(plan.retry, ["archive/first"]);
    assert_eq!(plan.changed, ["archive/second_changed"]);
    assert_eq!(plan.count(), 2);
    Ok(())
}

struct Client(Child, BufReader<ChildStdout>);
impl Client {
    fn start(dir: &Path) -> Result<Self> {
        let mut child = Command::new(env!("CARGO_BIN_EXE_ingest"))
            .arg(dir)
            .env("KNOWTHINGS_HOME", dir)
            .env("KNOWTHINGS_EXTRACT", dir.join("fake.mjs"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        let output = BufReader::new(child.stdout.take().unwrap());
        let mut c = Self(child, output);
        c.send(
            "init",
            "configure",
            json!({"archive_folders":[dir.join("archive")],"publish_folder":dir.join("out"),"spreadsheet":""}),
        )?;
        assert_eq!(c.line()?["result"], json!({}));
        Ok(c)
    }

    fn send(&mut self, id: &str, op: &str, input: Value) -> Result<()> {
        writeln!(self.0.stdin.as_mut().unwrap(), "{}", json!({"id":id,"op":op,"input":input}))?;
        Ok(())
    }

    fn line(&mut self) -> Result<Value> {
        let mut line = String::new();
        self.1.read_line(&mut line)?;
        Ok(serde_json::from_str(&line)?)
    }

    fn terminal(&mut self) -> Result<Value> {
        loop {
            let msg = self.line()?;
            if msg.get("progress").is_none() {
                return Ok(msg);
            }
        }
    }
}
impl Drop for Client {
    fn drop(&mut self) {
        self.0.stdin.take();
        let _ = self.0.wait();
    }
}

#[test]
fn error_chain_stays_in_the_local_log() -> Result<()> {
    let dir = scratch()?;
    let mut client = Client::start(dir.path())?;
    client.send("fail", "update_database", json!({"dry_run":true}))?;
    let reply = client.terminal()?;
    assert_eq!(reply["error"]["code"], "core_failed");
    assert!(!reply.to_string().contains("update failed"));
    assert!(fs::read_to_string(dir.path().join("keeper.log"))?.contains("update failed: "));
    Ok(())
}

#[test]
fn stop_before_publication_then_restart() -> Result<()> {
    let dir = scratch()?;
    let root = dir.path();
    let archive = root.join("archive");
    fs::create_dir(&archive)?;
    fs::write(archive.join("one.txt"), "first")?;
    let mut client = Client::start(root)?;
    client.send("bad", "search_documents", json!({}))?;
    assert_eq!(client.line()?["error"]["code"], "bad_input");
    client.send("a", "update_database", json!({}))?;
    client.send("b", "stop", json!({"target_id":"a"}))?;
    assert_eq!(client.terminal()?["result"]["state"], "stopped");
    assert_eq!(client.line()?["id"], "b");
    assert!(!root.join("out").join(POINTER).exists());
    drop(client);
    let mut client = Client::start(root)?;
    client.send("c", "update_database", json!({"dry_run":true}))?;
    assert_eq!(client.line()?["result"]["added"], json!(["archive/one.txt"]));
    Ok(())
}

#[test]
fn live_reuses_only_the_last_preview_of_the_same_folders() -> Result<()> {
    let dir = scratch()?;
    let root = dir.path();
    let archive = root.join("archive");
    fs::create_dir(&archive)?;
    let mut client = Client::start(root)?;
    for i in 1..=2 {
        fs::write(archive.join(i.to_string()), "new")?;
        client.send("p", "update_database", json!({"dry_run":true}))?;
        assert_eq!(client.line()?["result"]["added"].as_array().unwrap().len(), i);
    }
    fs::write(archive.join("late"), "later")?;
    client.send("go", "update_database", json!({}))?;
    assert_eq!(client.line()?["progress"]["added"], json!(["archive/1","archive/2"]));
    client.terminal()?;
    client.send("p", "update_database", json!({"dry_run":true}))?;
    assert_eq!(client.line()?["result"]["added"].as_array().unwrap().len(), 3);
    let other = root.join("other");
    fs::create_dir(&other)?;
    client.send("init", "configure", json!({"archive_folders":[other],"publish_folder":root.join("out"),"spreadsheet":""}))?;
    assert_eq!(client.line()?["result"], json!({}));
    client.send("go", "update_database", json!({}))?;
    assert_eq!(client.line()?["progress"]["added"], json!([]));
    Ok(())
}

#[test]
fn report_limits_only_the_list_of_new_paths() {
    let plan = delta::Plan { added: vec!["test".to_string(); 100_001], ..Default::default() };
    let report = plan.report();
    assert_eq!(report["added"].as_array().unwrap().len(), 1000);
    assert_eq!(report["added_count"], plan.count());
    assert_eq!(plan.added.len(), 100_001);
}

#[test]
fn seed_keeps_existing_text_and_retries_deferred_files() -> Result<()> {
    let dir = scratch()?;
    let root = dir.path();
    let archive = root.join("archive");
    fs::create_dir(&archive)?;
    for name in ["a", "b"] {
        fs::write(archive.join(name), "day")?;
    }
    let db = Connection::open(root.join("knowthings-v1.sqlite"))?;
    db.execute_batch(common::layout::DATABASE_SQL)?;
    db.execute_batch(
        "INSERT INTO file(file_id,path,name,folder,extension,size_bytes,modified_at,state,reason) VALUES
      (1,'archive/a','a','archive','',0,'2099-01-01T00:00:00Z','read',NULL),
      (2,'archive/b','b','archive','',0,'2099-01-01T00:00:00Z','not_read','no_reader'),
      (3,'elsewhere/c','c','elsewhere','',1,'2000-01-01T00:00:00Z','read',NULL)",
    )?;
    drop(db);
    let mut client = Client::start(root)?;
    client.send("p", "update_database", json!({"dry_run":true}))?;
    let plan = client.line()?;
    assert_eq!(plan["result"]["changed"], json!([]));
    assert_eq!(plan["result"]["retry"], json!(["archive/b"]));
    assert_eq!(plan["result"]["removed"], json!([]));
    Ok(())
}

#[cfg(feature = "gpu")]
fn link_models(source: &Path, root: &Path) -> Result<()> {
    for folder in ["kiwi", "kiwi/model", "model", "model/fp32"] {
        fs::create_dir(root.join(folder))?;
        for file in fs::read_dir(source.join(folder))? {
            let file = file?;
            if file.file_type()?.is_file() {
                fs::hard_link(file.path(), root.join(folder).join(file.file_name()))?;
            }
        }
    }
    // The publication only names it.
    fs::write(root.join("model/model.onnx.zst"), "packed")?;
    Ok(())
}

// Reads the files and stops before the vectors.
#[cfg(feature = "gpu")]
fn read_until_index(root: &Path) -> Result<()> {
    let mut client = Client::start(root)?;
    client.send("run", "update_database", json!({}))?;
    loop {
        let event = client.line()?;
        assert!(event.get("progress").is_some(), "{event}");
        if event["progress"]["step"] == "index" {
            break;
        }
    }
    client.send("stop", "stop", json!({"target_id":"run"}))?;
    assert_eq!(client.terminal()?["result"]["state"], "stopped");
    assert_eq!(client.line()?["result"], json!({}));
    drop(client);
    Ok(())
}

#[cfg(feature = "gpu")]
#[test]
fn the_same_content_is_extracted_once_unless_incomplete() -> Result<()> {
    let Some(source) = std::env::var_os("KNOWTHINGS_TEST_MODELS") else { return Ok(()) };
    let dir = scratch()?;
    let root = dir.path();
    link_models(Path::new(&source), root)?;
    let archive = root.join("archive");
    fs::create_dir(&archive)?;
    let note = "import {appendFileSync} from 'node:fs';
        const note=path=>appendFileSync(process.env.KNOWTHINGS_HOME+'/asked',path.replaceAll('\\\\','/').split('/').pop()+'\\n');";
    let script = EXTRACT.replace("const text=", "note(path);\n  const text=");
    fs::write(root.join("fake.mjs"), format!("{note}{script}"))?;
    let asked = || -> Result<Vec<String>> {
        let text = fs::read_to_string(root.join("asked"))?;
        let mut names: Vec<_> = text.lines().filter(|s| s.ends_with(".pdf")).map(str::to_owned).collect();
        names.sort();
        Ok(names)
    };
    // Two copies with an impostor of the same size, then two copies of each flag.
    for (name, text) in [
        ("a.pdf", "same text"),
        ("b.pdf", "same text"),
        ("c.pdf", "SAME TEXT"),
        ("d.pdf", "partial"),
        ("e.pdf", "partial"),
        ("g.pdf", "ocr_failed"),
        ("h.pdf", "ocr_failed"),
        ("i.pdf", "ocr_low_confidence"),
        ("j.pdf", "ocr_low_confidence"),
    ] {
        fs::write(archive.join(name), text)?;
    }
    read_until_index(root)?;
    let first = asked()?;
    assert_eq!(first, ["a.pdf", "c.pdf", "d.pdf", "e.pdf", "g.pdf", "h.pdf", "i.pdf"]);
    // The next update takes it from the database.
    fs::write(archive.join("f.pdf"), "same text")?;
    read_until_index(root)?;
    assert_eq!(asked()?, first);
    let db = index::open(root, true)?;
    for name in ["a.pdf", "b.pdf", "f.pdf"] {
        let id = stable_id(&format!("archive/{name}"));
        let (path, text, hash): (String, String, Vec<u8>) = db.query_row(
            "SELECT path,text,hash FROM file JOIN document USING(file_id) JOIN passage_place USING(text_id)
             JOIN passage USING(passage_id) JOIN fingerprint USING(file_id) WHERE file_id=?",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        assert_eq!((path, text.as_str()), (format!("archive/{name}"), "same text"));
        assert_eq!(hash, delta::digest(&archive.join(name), &Mutex::new(false))?);
    }
    assert_eq!(db.query_row("SELECT count(*) FROM partial_file", [], |r| r.get::<_, i64>(0))?, 2);
    Ok(())
}

#[cfg(feature = "gpu")]
#[test]
fn resume_with_real_models_and_publish_only_checked_work() -> Result<()> {
    let Some(source) = std::env::var_os("KNOWTHINGS_TEST_MODELS") else { return Ok(()) };
    let dir = scratch()?;
    let root = dir.path();
    link_models(Path::new(&source), root)?;
    let archive = root.join("archive/2505-Garden");
    fs::create_dir_all(&archive)?;
    fs::write(root.join("fake.mjs"), EXTRACT)?;
    for (name, text) in [("a", "first"), ("b", "partial"), ("c", "broken_korean"), ("d", "broken")] {
        fs::write(archive.join(name), text)?;
    }
    read_until_index(root)?;
    assert!(!root.join("out").join(POINTER).exists());
    let mut client = Client::start(root)?;
    client.send("resume", "update_database", json!({}))?;
    let plan = client.line()?;
    assert_eq!(plan["progress"]["added"], json!([]));
    assert_eq!(plan["progress"]["retry"], json!(["archive/2505-Garden/c", "archive/2505-Garden/d"]));
    let result = client.terminal()?;
    assert_eq!(result["result"]["state"], "done", "{result}");
    assert_eq!(result["result"]["read"], 0);
    // What was read in part is all the parts say of it.
    let published = || -> Result<(Vec<String>, i64)> {
        let store = Store::open(&root.join("pc"))?;
        let version = store.follow(&root.join("out"), |_| Ok(()))?;
        Catalogue::open(&View::new(store, version))?.ask(|db| {
            let mut partial = db.prepare("SELECT path || '/' || f.name FROM partial_file JOIN file f USING(file) JOIN folder USING(folder)")?;
            let partial = partial.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
            Ok((partial, db.query_row("SELECT count(*) FROM document", [], |r| r.get(0))?))
        })
    };
    assert_eq!(published()?, (vec!["archive/2505-Garden/b".into()], 2));
    let old = fs::read(root.join("out").join(POINTER))?;
    fs::rename(archive.join("b"), archive.join("moved"))?;
    fs::write(archive.join("a"), "a changed document")?;
    fs::remove_file(archive.join("c"))?;
    client.send("next", "update_database", json!({}))?;
    let plan = client.line()?;
    assert_eq!(plan["progress"]["moved"].as_array().unwrap().len(), 1);
    assert_eq!(plan["progress"]["retry"], json!([]));
    let result = client.terminal()?;
    assert_eq!(result["result"]["state"], "done", "{result}");
    assert_ne!(fs::read(root.join("out").join(POINTER))?, old);
    assert_eq!(published()?, (vec!["archive/2505-Garden/moved".into()], 2));
    Ok(())
}
