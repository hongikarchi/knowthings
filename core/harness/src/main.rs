//! Command-line harness that drives the core without a screen (issue #39): builds the database,
//! runs the search and the answer call, and measures them on the made question set.

mod judge;
mod report;
mod small_model;

use std::io::Write;
use std::panic::{AssertUnwindSafe, catch_unwind, resume_unwind};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use anyhow::{Context, Result, bail};
use common::model::{Device, Model};
use parts::store::{Store, View};
use search::packed::Packed;
use sha2::{Digest, Sha256};

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Some(cmd) = args.first() else { bail!("usage: harness <embed-speed|...> ...") };
    match cmd.as_str() {
        "embed-speed" => embed_speed(&args[1..]),
        "build" => build(&args[1..]),
        "judge" => judge_cmd(&args[1..]),
        "ask" => ask(&args[1..]),
        "passages" => passages_cmd(&args[1..]),
        "recall" => recall_cmd(&args[1..]),
        "results" => results(&args[1..]),
        "report" => report::print(&args[1..]),
        "vector-check" => vector_check(&args[1..]),
        "small-model" => small_model::make(&args[1..]),
        "parts" => make_parts(&args[1..]),
        "receive" => receive(&args[1..]),
        _ => bail!("unknown command {cmd}"),
    }
}

/// embed-speed <model.onnx> <tokenizer.json> <text file> <cpu|gpu> <batch> <count>
fn embed_speed(a: &[String]) -> Result<()> {
    let text = std::fs::read_to_string(&a[2])?;
    let device = if a[3] == "gpu" { Device::Gpu } else { Device::Cpu };
    let batch: usize = a[4].parse()?;
    let count: usize = a[5].parse()?;
    let chars: Vec<char> = text.chars().collect();
    let pieces: Vec<String> = (0..count).map(|i| chars.iter().cycle().skip(i * 97).take(420).collect()).collect();
    let t = Instant::now();
    let mut m = Model::load(&PathBuf::from(&a[0]), &PathBuf::from(&a[1]), 8, device)?;
    eprintln!("load {:.1} s", t.elapsed().as_secs_f64());
    let t = Instant::now();
    for c in pieces.chunks(batch) {
        let refs: Vec<&str> = c.iter().map(String::as_str).collect();
        m.embed(&refs)?;
    }
    let s = t.elapsed().as_secs_f64();
    eprintln!("{count} passages in {s:.1} s = {:.0} per second", count as f64 / s);
    Ok(())
}

/// build <corpus dir> <kiwi dir> <out.sqlite> <import:NPY:ORDER | model:ONNX:TOKENIZER:cpu|gpu:BATCH | none> [projects]
fn build(a: &[String]) -> Result<()> {
    let v: Vec<&str> = a[3].splitn(5, '|').collect();
    let vectors = match v[0] {
        "import" => ingest::Vectors::Import { npy: v[1].into(), order: v[2].into() },
        "model" => ingest::Vectors::Model {
            model_file: v[1].into(),
            tokenizer_file: v[2].into(),
            device: if v[3] == "gpu" { Device::Gpu } else { Device::Cpu },
            batch: v[4].parse()?,
        },
        _ => ingest::Vectors::None,
    };
    let opt = ingest::Options {
        corpus_dir: a[0].clone().into(),
        kiwi_dir: a[1].clone().into(),
        out: a[2].clone().into(),
        vectors,
        model_name: "bge-m3".into(),
        model_version: "BAAI/bge-m3, passages embedded at full precision on a GPU".into(),
        limit_projects: a.get(4).map(|s| s.parse()).transpose()?,
    };
    let rep = ingest::build(&opt)?;
    println!("{}", serde_json::to_string_pretty(&rep)?);
    Ok(())
}

/// parts <db> <folder> <model.onnx> [anew]: publishes the packed parts of a database into a folder of
/// this PC, going on from what is there.
fn make_parts(a: &[String]) -> Result<()> {
    let model = PathBuf::from(&a[2]);
    let bytes = std::fs::read(&model)?;
    let model = parts::ModelFile {
        name: model.file_name().unwrap_or_default().to_string_lossy().into(),
        size: bytes.len() as u64,
        sha256: format!("{:x}", Sha256::digest(&bytes)),
    };
    let settings = parts::make::Settings { groups: 8192, loose: 10_000, anew: a.get(3).is_some_and(|x| x == "anew") };
    let report = parts::make::publish(&PathBuf::from(&a[0]), &PathBuf::from(&a[1]), &model, &settings, &Mutex::new(false))?;
    println!("{}", serde_json::to_string_pretty(&report)?);
    Ok(())
}

/// receive <folder> <home>: receives the parts published in a folder as a reader's PC does.
fn receive(a: &[String]) -> Result<()> {
    let (start, store) = (Instant::now(), Store::open(&PathBuf::from(&a[1]))?);
    let mut told = 0;
    let version = store.follow(&PathBuf::from(&a[0]), |p| {
        let seconds = start.elapsed().as_secs();
        if seconds >= told {
            eprintln!("{seconds} s: {} of {} MB left", p.left / 1_000_000, p.total / 1_000_000);
            told = seconds + 5;
        }
    })?;
    println!("version {} received in {:.1} s", version.pointer.version, start.elapsed().as_secs_f64());
    Ok(())
}

/// The working database of `<data>`: `<db>`, `<db>|<home>` or `<db>|<home>|<folder>|<part>`. With a
/// home, that is a PC's folder of received parts, the search reads those, and the database only says
/// what is right. With the folder they are published in, the copy stops once the part has arrived,
/// and the search reads the rest from there.
fn database(data: &str) -> PathBuf {
    data.split('|').next().unwrap().into()
}

/// Receives the parts up to one, and then stops the copy.
fn receive_until(store: &Arc<Store>, folder: &str, part: &str) -> Result<()> {
    struct Arrived;
    // the copy knows no other end than its last block or a failure
    let stop = |_| {
        let view = View::new(store.clone(), store.current().unwrap());
        if view.version().part(part).is_ok_and(|p| view.holds(p)) {
            resume_unwind(Box::new(Arrived));
        }
    };
    match catch_unwind(AssertUnwindSafe(|| store.follow(&PathBuf::from(folder), stop))) {
        Ok(done) => done.map(|_| ()),
        Err(why) if why.is::<Arrived>() => Ok(()),
        Err(why) => resume_unwind(why),
    }
}

/// Opens the reader on `<data>` with the files under `data\build`.
fn open_reader(data: &str, build: &str) -> Result<search::reader::Reader> {
    let b = PathBuf::from(build);
    let store: Box<dyn search::store::Store> = match data.split('|').collect::<Vec<_>>()[..] {
        [_, home, ref copy @ ..] => {
            let store = Store::open(&PathBuf::from(home))?;
            if let [folder, part] = copy {
                receive_until(&store, folder, part)?;
            }
            let version = store.current().context("no parts received")?;
            Box::new(Packed::open(View::new(store, version))?)
        }
        _ => Box::new(search::store::WorkingDatabase::open(&database(data))?),
    };
    let language = search::reader::Language::load(&b.join("kiwi"))?;
    language.load_model(&b.join("model").join("bge-m3-int8.onnx"), &b.join("model").join("tokenizer.json"))?;
    search::reader::Reader::open(
        store,
        language.into(),
        match std::env::var("KNOWTHINGS_SETTINGS") {
            Ok(p) => serde_json::from_str(&std::fs::read_to_string(p)?)?,
            Err(_) => search::settings::Settings::default(),
        },
    )
}

/// judge <data> <build dir> <questions dir> <budget> <none|codex|claude|both> <out.jsonl> [half] [first n]
fn judge_cmd(a: &[String]) -> Result<()> {
    let mut reader = open_reader(&a[0], &a[1])?;
    let gold = judge::Gold::load(&database(&a[0]))?;
    let half = a.get(6).map(String::as_str).unwrap_or("judging");
    let mut qs = judge::judging_questions(&PathBuf::from(&a[2]), half)?;
    if let Some(n) = a.get(7) {
        qs.truncate(n.parse()?);
    }
    let workdir = PathBuf::from(&a[5]).with_extension("work");
    let asker = (a[4] != "none").then(|| judge::asker(&a[4], &workdir));
    let limit = reader.settings.answer_timeout_seconds;
    judge::run(&mut reader, &gold, &qs, a[3].parse()?, asker.as_ref(), a[4].ends_with("+retry"), &PathBuf::from(&a[5]), limit)
}

/// results <data> <build dir> <questions dir> <out.jsonl>: what the search gives for every made
/// question, whole, to compare two programs or two forms of the data. No AI call.
fn results(a: &[String]) -> Result<()> {
    let reader = open_reader(&a[0], &a[1])?;
    let mut out = std::fs::File::create(&a[3])?;
    for half in ["tuning", "judging"] {
        for q in judge::judging_questions(&PathBuf::from(&a[2]), half)? {
            let result = reader.search(&q.q, 2026)?;
            let mut line = serde_json::json!({"qid": q.qid, "result": result});
            // numbers mean something in their own data only
            for (list, numbers) in [("ranked", &result.ranked), ("word_list", &result.word_list), ("meaning_list", &result.meaning_list)] {
                let names = reader.store.names(numbers)?;
                line["result"][list] = names.iter().map(|n| n.doc_id).collect::<Vec<_>>().into();
            }
            writeln!(out, "{line}")?;
        }
    }
    Ok(())
}

/// ask <data> <build dir> <program> <question>: one question end to end, printed as JSON
fn ask(a: &[String]) -> Result<()> {
    let reader = open_reader(&a[0], &a[1])?;
    let r = reader.search(&a[3], 2026)?;
    if a[2] == "none" {
        println!("{}", serde_json::to_string_pretty(&serde_json::json!({"timings": r.timings, "chars": r.chars, "picked": r.picked.len()}))?);
        return Ok(());
    }
    let asker = judge::asker(&a[2], &std::env::temp_dir().join("knowthings-ask"));
    let o = asker.answer(&reader, &a[3], &r, reader.settings.answer_timeout_seconds)?;
    println!("{}", serde_json::to_string_pretty(&serde_json::json!({"timings": r.timings, "chars": r.chars, "documents": r.ranked.len(), "picked": r.picked.len(), "outcome": o}))?);
    Ok(())
}

/// vector-check <db> <build dir> <count> <cpu|gpu>: embeds the first passages again with the
/// full-precision model and compares them with the stored vectors (cosine against the bytes).
fn vector_check(a: &[String]) -> Result<()> {
    let b = PathBuf::from(&a[1]);
    let device = if a[3] == "gpu" { Device::Gpu } else { Device::Cpu };
    let mut m = Model::load(&b.join("model").join("fp32").join("model.onnx"), &b.join("model").join("tokenizer.json"), 8, device)?;
    let c = rusqlite::Connection::open(&a[0])?;
    let n: i64 = a[2].parse()?;
    let rows: Vec<(String, Vec<u8>)> = c
        .prepare("SELECT t.text, v.vector FROM passage t JOIN passage_vector v ON v.passage_id = t.passage_id WHERE t.passage_id <= ?1 ORDER BY t.passage_id")?
        .query_map([n], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let t = Instant::now();
    let mut cos = Vec::new();
    for chunk in rows.chunks(32) {
        let texts: Vec<&str> = chunk.iter().map(|r| r.0.trim()).collect();
        for (v, r) in m.embed(&texts)?.iter().zip(chunk) {
            cos.push(common::vectors::cosine_bytes(v, &r.1));
        }
    }
    let s = t.elapsed().as_secs_f64();
    cos.sort_by(f32::total_cmp);
    let mean = cos.iter().sum::<f32>() / cos.len() as f32;
    println!("{} passages, {:.0} per second; cosine with stored vectors: mean {mean:.4}, lowest {:.4}, 1st percentile {:.4}", cos.len(), cos.len() as f64 / s, cos[0], cos[cos.len() / 100]);
    Ok(())
}

/// passages <data> <build dir> <questions dir> <gold spans tsv> <budget> <out.jsonl>
fn passages_cmd(a: &[String]) -> Result<()> {
    let mut reader = open_reader(&a[0], &a[1])?;
    let gold = judge::Gold::load(&database(&a[0]))?;
    let qs = judge::judging_questions(&PathBuf::from(&a[2]), "judging")?;
    judge::passages(&mut reader, &gold, &qs, &PathBuf::from(&a[3]), a[4].parse()?, &PathBuf::from(&a[5]))
}

/// recall <data> <build dir> <questions dir> <out.jsonl>
fn recall_cmd(a: &[String]) -> Result<()> {
    let reader = open_reader(&a[0], &a[1])?;
    let gold = judge::Gold::load(&database(&a[0]))?;
    let qs = judge::judging_questions(&PathBuf::from(&a[2]), "judging")?;
    judge::recall(&reader, &gold, &qs, &PathBuf::from(&a[3]))
}
