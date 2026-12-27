//! A made-up office: a working database of a few documents, for the tests of the parts and of the
//! search over them.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;

use anyhow::{Context, Result};
use common::layout::{DATABASE_SQL, LAYOUT_VERSION, normalize_alias, stable_id};
use common::model::DIMS;
use common::vectors::{BITS_BYTES, to_bits, to_bytes};
use parts::ModelFile;
use parts::make::{Settings, publish};
use parts::store::{Store, View};
use rusqlite::{Connection, params};

#[derive(Clone)]
pub struct Paper {
    /// share/project/.../name
    pub path: String,
    pub part: Option<String>,
    pub date: Option<String>,
    pub passages: Vec<String>,
}

impl Paper {
    pub fn id(&self) -> i64 {
        stable_id(&self.part.as_ref().map_or(self.path.clone(), |p| format!("{}\n{p}", self.path)))
    }

    pub fn text(&self) -> String {
        self.passages.concat()
    }
}

/// Reproducible numbers that look like chance.
pub fn chance(seed: &mut u64) -> u64 {
    *seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
    *seed >> 33
}

/// The meaning of a text: the sum of a vector of its own for each word.
pub fn meaning(text: &str) -> Vec<f32> {
    let mut sum = vec![0.2f32; DIMS];
    for word in text.split_whitespace() {
        let mut seed = stable_id(word) as u64;
        sum.iter_mut().for_each(|x| *x += (chance(&mut seed) % 2001) as f32 / 1000.0 - 1.0);
    }
    let length = sum.iter().map(|x| x * x).sum::<f32>().sqrt();
    sum.iter().map(|x| x / length).collect()
}

/// Pairs of letters, as the analyzer gives them for the second column.
pub fn pairs(text: &str) -> String {
    let letters: Vec<char> = text.chars().filter(|c| !c.is_whitespace()).collect();
    letters.windows(2).map(|w| w.iter().collect::<String>()).collect::<Vec<_>>().join(" ")
}

/// Papers with words by chance. Every tenth repeats the text of another, every fifth a passage.
pub fn papers(count: usize, seed: u64) -> Vec<Paper> {
    let (mut s, mut all) = (seed, Vec::<Paper>::new());
    for i in 0..count {
        let project = chance(&mut s) % 7;
        let words = |s: &mut u64| -> String {
            let n = 5 + chance(s) % 40;
            // Few words are frequent and many are rare.
            (0..n).map(|_| format!("w{} ", chance(s) % (1 + chance(s) % 600))).collect()
        };
        let mut passages: Vec<String> = (0..1 + chance(&mut s) % 6).map(|_| words(&mut s)).collect();
        if i % 10 == 9 {
            passages = all[chance(&mut s) as usize % i].passages.clone();
        } else if i % 5 == 4 {
            let other = &all[chance(&mut s) as usize % i].passages;
            passages.push(other[0].clone());
            passages.push(other[0].clone());
        }
        let date = (i % 4 > 0).then(|| format!("20{:02}-01-0{}", 10 + i % 15, 1 + i % 9));
        all.push(Paper { path: format!("share/project {project}/folder {}/paper {seed} {i}.pdf", i % 3), part: None, date, passages });
    }
    all
}

/// Writes the working database of the papers. `turn` changes the ids that a build may give anew.
pub fn database(file: &Path, papers: &[Paper], turn: i64) -> Result<()> {
    let _ = std::fs::remove_file(file);
    let mut db = Connection::open(file)?;
    db.execute_batch("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA foreign_keys = OFF;")?;
    db.execute_batch(DATABASE_SQL)?;
    let db = db.transaction()?;
    for (key, value) in [
        ("layout_version", LAYOUT_VERSION),
        ("built_at", "2024-05-06T07:08:09+00:00"),
        ("read_up_to", "2024-05-06"),
        ("archive_root", ""),
        ("analyzer_name", "made up"),
        ("analyzer_version", "1"),
        ("analyzer_settings", "{}"),
        ("model_name", "made up"),
        ("model_version", "1"),
        ("vector_dims", "1024"),
        ("vector_bytes_method", "{}"),
    ] {
        db.execute("INSERT INTO meta VALUES (?1, ?2)", [key, value])?;
    }

    let project = |path: &str| path.split('/').nth(1).unwrap().to_string();
    let mut projects: Vec<String> = papers.iter().map(|p| project(&p.path)).chain(["project unread".to_string()]).collect();
    projects.sort();
    projects.dedup();
    for (i, name) in projects.iter().enumerate() {
        let id = stable_id(name);
        db.execute(
            "INSERT INTO project (project_id, folder_name, name, start_month, use) VALUES (?1, ?2, ?3, '2020-01', ?4)",
            params![id, name, format!("The {name}"), (i % 2 == 0).then_some("housing")],
        )?;
        db.execute("INSERT INTO project_alias VALUES (?1, ?2, ?3, 'folder')", params![normalize_alias(name), name, id])?;
        db.execute("INSERT INTO project_alias VALUES (?1, ?2, ?3, 'names_v1')", params![format!("p{i}"), format!("P {i}"), id])?;
        db.execute("INSERT INTO card VALUES (?1, ?2, 'use', ?3)", params![i + 1, id, format!("housing {i}")])?;
        for (n, reason) in ["model", "photograph", "model"].iter().enumerate().take(1 + i % 3) {
            let (folder, file) = (format!("share/{name}/unread"), format!("한글 {n}.skp"));
            let path = format!("{folder}/{file}");
            db.execute(
                "INSERT INTO file VALUES (?1, ?2, ?3, ?4, ?5, 'skp', ?6, '2020-02-03T04:05:06.7+00:00', 'not_read', ?7, ?8, ?9)",
                params![stable_id(&path), id, path, folder, file, 1000 * n, reason, (n == 1).then_some("2020-01-01"), (n == 1).then_some("year")],
            )?;
        }
    }

    let (mut passages, mut texts, mut words) = (BTreeMap::<&str, i64>::new(), BTreeMap::<String, i64>::new(), BTreeMap::<String, i64>::new());
    for paper in papers {
        let id = paper.id();
        let group = words.entry(paper.text().replace(' ', "")).or_insert(id);
        *group = id.min(*group);
    }
    let mut bits = vec![0u8; 4096 * BITS_BYTES];
    for paper in papers {
        let (id, file, project) = (paper.id(), stable_id(&paper.path), stable_id(&project(&paper.path)));
        let (folder, name) = paper.path.rsplit_once('/').unwrap();
        let precision = paper.date.as_ref().map(|_| "day");
        db.execute(
            "INSERT OR IGNORE INTO file VALUES (?1, ?2, ?3, ?4, ?5, 'pdf', 9, '2021-02-03T04:05:06+00:00', 'read', NULL, ?6, ?7)",
            params![file, project, paper.path, folder, name, paper.date, precision],
        )?;
        let next = texts.len() as i64 * 2 + turn;
        let text = *texts.entry(paper.text()).or_insert(next);
        if text == next {
            let whole = paper.text();
            db.execute("INSERT INTO document_text VALUES (?1, ?2, ?3)", params![text, whole.chars().count(), whole.len()])?;
            let mut at = 0;
            for passage in &paper.passages {
                let next = 1 + (passages.len() as i64 * 3 + turn) % 4093;
                let p = *passages.entry(passage).or_insert(next);
                if p == next {
                    let vector = meaning(passage);
                    db.execute("INSERT INTO passage VALUES (?1, ?2)", params![p, passage])?;
                    db.execute("INSERT INTO passage_index (rowid, body, body_bigrams) VALUES (?1, ?2, ?3)", params![p, passage, pairs(passage)])?;
                    db.execute("INSERT INTO passage_vector VALUES (?1, ?2)", params![p, to_bytes(&vector)])?;
                    bits[(p as usize - 1) * BITS_BYTES..p as usize * BITS_BYTES].copy_from_slice(&to_bits(&vector));
                }
                db.execute("INSERT INTO passage_place VALUES (?1, ?2, ?3)", params![text, at, p])?;
                at += passage.len();
            }
        }
        db.execute(
            "INSERT INTO document VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pdf', 3, ?7, ?8, NULL)",
            params![id, file, paper.part, project, paper.date, precision, text, words[&paper.text().replace(' ', "")]],
        )?;
        db.execute(
            "INSERT INTO document_index (rowid, file_name, folder_path, first_line) VALUES (?1, ?2, ?3, ?4)",
            params![id, name, folder.replace('/', " "), paper.passages[0]],
        )?;
    }
    db.execute("INSERT INTO passage_bits VALUES (1, ?1)", [bits])?;
    // Documents of one project and folder are versions of one another here.
    db.execute_batch(
        "UPDATE document SET version_group = g.first
         FROM (SELECT f.folder AS folder, min(doc_id) AS first, count(*) AS n FROM document JOIN file f USING (file_id) GROUP BY 1) g, file f
         WHERE f.file_id = document.file_id AND g.folder = f.folder AND n > 1",
    )?;
    db.commit()?;
    Ok(())
}

/// Publishes `working.sqlite` of a folder, and receives its parts as a PC does.
pub fn received(dir: &Path) -> Result<View> {
    let folder = dir.join("published");
    std::fs::create_dir(&folder)?;
    let model = ModelFile { name: "model.onnx".into(), size: 1, sha256: "0".repeat(64) };
    publish(&dir.join("working.sqlite"), &folder, &model, &Settings { groups: 8, loose: 700, anew: false }, &Mutex::new(false))?;
    let store = Store::open(&dir.join("pc"))?;
    store.follow(&folder, |_| Ok(()))?;
    let version = store.current().context("nothing has arrived")?;
    Ok(View::new(store, version))
}
