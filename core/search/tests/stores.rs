//! The packed parts say what the working database says: before they have arrived, after that, and
//! after updates.

#[allow(dead_code)]
#[path = "../../parts/tests/office/mod.rs"]
mod office;

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;

use anyhow::{Context, Result};
use office::{Paper, database, meaning, papers};
use parts::ModelFile;
use parts::make::{self, publish};
use parts::store::{Store as Parts, View};
use search::packed::Packed;
use search::settings::Settings;
use search::store::{Store, WorkingDatabase, Word};

const QUESTIONS: [&str; 4] = ["w1 w2 w3", "w40 w7", "w0 w0 w13 w150", "w311"];

/// What a store says, by names that every store gives alike.
#[derive(Debug, PartialEq)]
struct Said {
    projects: Vec<(i64, Vec<String>, String)>,
    /// By id.
    documents: BTreeMap<i64, Document>,
    words: BTreeMap<(String, bool), Places>,
}

#[derive(Debug, PartialEq)]
struct Document {
    name: String,
    date: Option<String>,
    year: u32,
    text: String,
    names_words: u32,
    project: i64,
    first_copy: i64,
}

/// How often a word stands in each passage, and in each document and column.
#[derive(Debug, PartialEq)]
struct Places {
    passages: BTreeMap<String, u32>,
    documents: BTreeMap<(i64, u8), u32>,
}

struct Read {
    said: Said,
    /// How many documents hold each passage, and those that one holds.
    places: Vec<u32>,
    held: Vec<u32>,
    texts: Vec<String>,
}

fn read(store: &mut dyn Store) -> Result<Read> {
    let outline = store.outline()?;
    let (first, projects) = (outline.first, outline.projects);
    let d = &first.documents;
    let live: Vec<u32> = (0..d.live.len() as u32).filter(|&i| d.live[i as usize]).collect();
    let mut places = vec![0; first.words.len()];
    live.iter().flat_map(|&i| first.texts.row(d.text[i as usize] as usize)).for_each(|&p| places[p as usize] += 1);
    let held: Vec<u32> = (0..).zip(&places).filter(|(_, n)| **n > 0).map(|(p, _)| p).collect();
    let mut texts = vec![String::new(); places.len()];
    held.iter().zip(store.texts(&held)?).for_each(|(&p, text)| texts[p as usize] = text);
    let names = store.names(&live)?;
    let ids: BTreeMap<u32, i64> = live.iter().copied().zip(names.iter().map(|n| n.doc_id)).collect();
    let project = |number: u32| projects.iter().find(|p| p.number == number).map_or(0, |p| p.id);
    let documents = live.iter().zip(names).map(|(&i, name)| {
        let at = i as usize;
        let text = first.texts.row(d.text[at] as usize).iter().map(|&p| texts[p as usize].as_str()).collect();
        let document = Document {
            name: name.file,
            date: name.date,
            year: d.year[at],
            text,
            names_words: first.names_words[at],
            project: project(d.project[at]),
            first_copy: ids[&d.copy[at]],
        };
        (name.doc_id, document)
    });
    let documents = documents.collect();
    let forms: Vec<(String, bool)> =
        (0..160).map(|n| (format!("w{n}"), false)).chain((0..100).map(|n| (format!("{}{}", n / 10, n % 10), true))).collect();
    let asked: Vec<Word> = forms.iter().map(|(form, bigram)| Word { form, bigram: *bigram, extra: false }).collect();
    let found = store.find(&asked)?.into_iter().map(|found| {
        let passages = found.passages.into_iter().filter(|p| places[p.0 as usize] > 0).map(|(p, n)| (texts[p as usize].clone(), n));
        let documents = found.documents.into_iter().filter_map(|(d, column, n)| Some(((*ids.get(&d)?, column), n)));
        Places { passages: passages.collect(), documents: documents.collect() }
    });
    let words = forms.iter().cloned().zip(found).collect();
    let projects = projects.iter().map(|p| Ok((p.id, p.names.clone(), store.facts(p.number)?))).collect::<Result<_>>()?;
    Ok(Read { said: Said { projects, documents, words }, places, held, texts })
}

/// By text: how near each passage that a document holds is to the question.
fn nearness(store: &dyn Store, read: &Read, question: &str) -> Result<BTreeMap<String, f64>> {
    let near = store.cosines(&meaning(question), &read.held)?;
    Ok(read.held.iter().map(|&p| read.texts[p as usize].clone()).zip(near).collect())
}

/// The nearest passages, best first, by their text.
fn nearest(store: &dyn Store, read: &Read, question: &str, settings: &Settings) -> Result<Vec<(f64, String)>> {
    let mut best = store.nearest(&meaning(question), &read.places, settings)?.best;
    best.sort_by(|a, b| b.0.total_cmp(&a.0));
    Ok(best.into_iter().map(|(v, p)| (v, read.texts[p as usize].clone())).collect())
}

fn make(papers: &[Paper], turn: i64, folder: &Path) -> Result<WorkingDatabase> {
    let file = folder.with_extension("working.sqlite");
    database(&file, papers, turn)?;
    let model = ModelFile { name: "model.onnx".into(), size: 1, sha256: "0".repeat(64) };
    publish(&file, folder, &model, &make::Settings { groups: 8, loose: 700, anew: false }, &Mutex::new(false))?;
    WorkingDatabase::open(&file)
}

fn open(parts: &std::sync::Arc<Parts>) -> Result<Packed> {
    Packed::open(View::new(parts.clone(), parts.current().context("nothing has arrived")?))
}

#[test]
fn parts_say_what_the_working_database_says() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let folder = dir.path().join("published");
    std::fs::create_dir(&folder)?;
    let parts = Parts::open(&dir.path().join("pc"))?;
    let settings = Settings { meaning_passages: 40, ..Settings::default() };
    let mut all = papers(300, 1);
    let mut dead = Vec::new();
    for turn in 0..4 {
        if turn > 0 {
            // some go, some come, and one gets another name
            all.drain(5 * turn..5 * turn + 9);
            all.extend(papers(20, 100 + turn as u64));
            all[60].path = format!("share/project 2/folder 1/w{turn} named anew.pdf");
        }
        let mut working = make(&all, turn as i64 % 2, &folder)?;
        let known = read(&mut working)?;

        // before the parts have arrived, from the folder
        let mut early = None;
        parts.follow(&folder, |progress| {
            if early.is_none() && turn == 0 {
                assert_eq!(progress.left, progress.total);
                let ask = || -> Result<_> {
                    let mut packed = open(&parts)?;
                    let read = read(&mut packed)?;
                    let best = QUESTIONS.map(|q| nearest(&packed, &read, q, &settings).unwrap());
                    let near = packed.nearest(&meaning(QUESTIONS[0]), &read.places, &settings)?;
                    assert!(near.known.is_some_and(|known| read.held.iter().all(|p| known.contains_key(p))));
                    Ok((read.said, best))
                };
                early = Some(ask()?);
            }
            Ok(())
        })?;

        let mut packed = open(&parts)?;
        let arrived = read(&mut packed)?;
        assert_eq!(arrived.said, known.said);
        dead.push(arrived.places.len() > arrived.held.len());
        let best = QUESTIONS.map(|q| nearest(&packed, &arrived, q, &settings).unwrap());
        if let Some((said, early)) = early {
            assert_eq!(said, known.said);
            assert_eq!(early, best);
        }
        for (question, best) in QUESTIONS.iter().zip(best) {
            let (exact, near) = (nearness(&working, &known, question)?, nearness(&packed, &arrived, question)?);
            assert_eq!(exact.len(), near.len());
            // two bits cut off 0.0115 of a vector on the average (0.119 of its square, over 1,024 numbers)
            let errors: Vec<f64> = near.iter().map(|(text, near)| (near - exact[text]).abs()).collect();
            let average = (errors.iter().map(|e| e * e).sum::<f64>() / errors.len() as f64).sqrt();
            assert!(average < 0.013 && errors.iter().all(|e| *e < 0.06), "{average}");
            // the best of all, and none that no document holds
            let mut order: Vec<f64> = near.values().copied().collect();
            order.sort_by(|a, b| b.total_cmp(a));
            assert_eq!(best.iter().map(|b| b.0).collect::<Vec<_>>(), order[..40]);
            assert!(best.iter().all(|(v, text)| near[text] == *v));
        }
    }
    // two updates left numbers that no document holds, and for the third everything was made anew
    assert_eq!(dead, [false, true, true, false]);
    Ok(())
}
