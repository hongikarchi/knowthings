//! One question, from its request to its checked answer.
use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

use anyhow::{Context, Result, bail, ensure};
use parts::Trouble;
use search::answer::{CORRECTION, MORE_RULE, Quote, WIDEN};
use search::archive;
use search::packed::Packed;
use search::reader::{SearchResult, same_passage};
use search::settings::Settings;
use search::store::Store;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::session::{Limit, Session};
use crate::versions::{Database, Versions};

const REWRITE: &str = r#"Rewrite the following follow-up in Korean into a single self-contained search question. Resolve references using the previous dialogue. Keep exact project names, dates and key terms. Do not answer. Only {"standalone":"..."}"#;
const ANSWER: &str = r#"Give a short Korean answer based ONLY on the supplied passages of this question. Return one JSON object:
{"found":true,"sentences":[{"text":"...","citations":[{"source":"S1","text":"..."}]}]}
Each sentence needs its own citations. Use only the given labels, at most 10 different documents. Citation text is a short exact quote copied character for character from that passage including spacing and punctuation, never shortened, joined or translated, or null if no quote. Do not include quotes or labels inside the sentence itself. If the sources do not answer, return {"found":false}."#;

#[derive(Deserialize)]
struct Draft {
    found: bool,
    #[serde(default)]
    sentences: Vec<Sentence>,
    #[serde(default)]
    more: Vec<String>,
}
#[derive(Deserialize)]
struct Sentence {
    text: String,
    citations: Vec<Quote>,
}

struct Place {
    doc_id: i64,
    /// The document's number in the version.
    document: u32,
    start: usize,
    text: String,
}

fn add(input: &mut String, places: &mut HashMap<String, Place>, place: Place) {
    let key = format!("S{}", places.len() + 1);
    let first = places.iter().filter(|(_, p)| p.text == place.text).map(|(k, _)| k).min_by_key(|k| (k.len(), *k));
    let same = first.map(|k| same_passage(k));
    input.push_str(&format!("{key} {}\n", same.as_deref().unwrap_or(place.text.trim())));
    places.insert(key, place);
}

fn sources(found: &SearchResult, ranked: &Value) -> (String, HashMap<String, Place>) {
    let mut input = String::new();
    let mut places = HashMap::new();
    let groups = found.picked.chunk_by(|a, b| a.document == b.document);
    for (doc, group) in ranked["documents"].as_array().unwrap().iter().zip(groups) {
        let (doc_id, document) = (group[0].doc_id, group[0].document);
        input.push_str(&found.headers[&doc_id]);
        for p in doc["passages"].as_array().unwrap() {
            let (start, text) = (p["start_byte"].as_u64().unwrap() as usize, p["text"].as_str().unwrap().into());
            add(&mut input, &mut places, Place { doc_id, document, start, text });
        }
    }
    (input, places)
}

fn draft(v: Value, places: &HashMap<String, Place>) -> Result<Draft> {
    let d: Draft = serde_json::from_value(v)?;
    if d.found {
        ensure!(
            !d.sentences.is_empty()
                && d.sentences.iter().all(|s| !s.text.trim().is_empty()
                    && !s.citations.is_empty()
                    && s.citations.iter().all(|q| places.contains_key(&q.source))),
            "missing citation"
        );
    }
    Ok(d)
}

fn locate(p: &Place, quote: &str, doc: &str) -> Option<usize> {
    if quote.trim().is_empty() {
        return None;
    }
    p.text
        .find(quote)
        .map(|at| p.start + at)
        .filter(|&at| doc.get(at..).is_some_and(|s| s.starts_with(quote)))
        .or_else(|| doc.find(quote))
}

fn checked(
    store: &Packed,
    session: &mut Session,
    limit: &Limit,
    mut d: Draft,
    places: &HashMap<String, Place>,
) -> Result<(Vec<Value>, Vec<Value>)> {
    let mut docs = HashMap::new();
    let mut missing = Vec::new();
    let mut prompt = String::new();
    for q in d.sentences.iter_mut().flat_map(|s| &mut s.citations) {
        let p = &places[&q.source];
        if let std::collections::hash_map::Entry::Vacant(e) = docs.entry(p.document) {
            e.insert(store.document_text(p.document)?);
        }
        if let Some(text) = &q.text
            && locate(p, text, &docs[&p.document]).is_none()
        {
            prompt.push_str(&format!("{}\nPassage: {}\n", serde_json::to_string(q)?, p.text));
            missing.push(q);
        }
    }
    if !missing.is_empty()
        && let Ok(fixes) = session.call(&format!("{CORRECTION}\n{prompt}"), limit, |v| {
            Ok(serde_json::from_value::<Vec<Quote>>(v["quotes"].clone())?)
        })
    {
        for (q, fix) in missing.into_iter().zip(fixes) {
            if q.source == fix.source && fix.text.is_some() {
                q.text = fix.text;
            }
        }
    }
    let max_sources = Settings::default().max_sources;
    let mut sources: Vec<Value> = Vec::new();
    let mut sentences = Vec::new();
    for s in d.sentences {
        let mut citations = Vec::new();
        let mut valid = true;
        for q in s.citations {
            let p = &places[&q.source];
            let n = match sources.iter().position(|s| s["doc_id"] == p.doc_id) {
                Some(i) => i + 1,
                None => {
                    ensure!(sources.len() < max_sources, "too many sources");
                    let mut source = archive::reference(store, p.document)?;
                    source["number"] = json!(sources.len() + 1);
                    sources.push(source);
                    sources.len()
                }
            };
            let mut range = json!({"start_byte":p.start,"byte_length":p.text.len()});
            let mut quote = Value::Null;
            if let Some(t) = q.text {
                if let Some(at) = locate(p, &t, &docs[&p.document]) {
                    quote = json!({"text":t,"start_byte":at});
                    if at < p.start || at + t.len() > p.start + p.text.len() {
                        range = json!({"start_byte":at,"byte_length":t.len()});
                    }
                } else {
                    valid = false;
                }
            }
            citations.push(json!({"source":n,"quote":quote,"passage":range}));
        }
        sentences.push(json!({"text":s.text,"checked":valid,"citations":citations}));
    }
    Ok((sentences, sources))
}

fn write(
    database: &Database,
    session: &mut Session,
    limit: &Limit,
    question: &str,
    found: &SearchResult,
    ranked: &Value,
) -> Result<(Draft, HashMap<String, Place>)> {
    let (mut input, mut places) = sources(found, ranked);
    if let Some(f) = &found.project_facts {
        input.push_str(&format!("Project context (cite the document passages): {f}\n"));
    }
    if found.weak_match {
        input.push_str("Both search signals are weak.\n");
    }
    let task = format!("{ANSWER}{MORE_RULE}\nQuestion: {question}\n{input}");
    let mut d = session.call(&task, limit, |v| draft(v, &places))?;
    if !d.more.is_empty() {
        let (mut more, mut seen) = (String::new(), Vec::new());
        for key in &d.more {
            let Some(&Place { doc_id, document, .. }) = places.get(key) else { continue };
            if seen.contains(&doc_id) {
                continue;
            }
            seen.push(doc_id);
            more.push_str(&found.headers[&doc_id]);
            let next = found.next.get(&doc_id).map_or(&[][..], |next| next);
            let (starts, passages) = (database.store.starts(document)?, database.store.passages(document));
            for (passage, text) in next.iter().zip(database.store.texts(next)?) {
                let at = passages.iter().position(|p| p == passage).context("no such passage")?;
                add(&mut more, &mut places, Place { doc_id, document, start: starts[at], text });
            }
            if seen.len() == Settings::default().more_documents {
                break;
            }
        }
        d = session.call_with_context(
            &format!("{ANSWER}\nAnswer now, no further requests. Question: {question}\nAdditional passages:\n{more}"),
            &input,
            limit,
            |v| draft(v, &places),
        )?;
    }
    Ok((d, places))
}

/// Searches, and says what was found as the tools do.
pub fn search(database: &Database, question: &str, terms: &[String]) -> Result<(SearchResult, Value)> {
    let year = "SELECT CAST(strftime('%Y','now','localtime') AS INTEGER)";
    let year = database.store.ask(|db| Ok(db.query_row(year, [], |r| r.get(0))?))?;
    let found = database.search_wider(question, terms, year)?;
    let ranked = archive::ranked(&database.store, &found)?;
    Ok((found, ranked))
}

fn limit(stopped: &AtomicBool) -> Limit<'_> {
    Limit { until: Instant::now() + Duration::from_secs_f64(Settings::default().answer_timeout_seconds), stopped }
}

/// Answers a turn. When only the words of the question could be searched, that answer goes out as a
/// draft, and the question is asked again as soon as the meaning model is there.
pub fn answer(versions: &Versions, session: &Mutex<Session>, stopped: &AtomicBool, turn: &Value, say: impl Fn(Value)) -> Result<Value> {
    let Ok(mut live) = session.try_lock() else { bail!("request_running") };
    let end = Instant::now() + Duration::from_secs_f64(Settings::default().model_wait_seconds);
    versions.wait_for_data(stopped, &say)?;
    versions.wait_for_model(Some(end), stopped, &say)?;

    let time = limit(stopped);
    let first = understand(&mut live, &time, turn, &say).and_then(|asked| {
        let database = versions.active()?;
        let answer = once(&database, &mut live, &time, turn, &asked, &say)?;
        Ok((asked, answer))
    });
    if first.is_err() || time.check().is_err() {
        *live = Session::default();
    }
    let (asked, (mut answer, words_only)) = first?;
    if !words_only {
        return Ok(answer);
    }
    // the next question need not wait for the second answer, which has a session of its own
    drop(live);
    answer["can_widen"] = false.into();
    say(json!({"draft": answer}));
    versions.wait_for_model(None, stopped, |_| {})?;
    let database = versions.active()?;
    Ok(once(&database, &mut Session::default(), &limit(stopped), turn, &asked, &say)?.0)
}

/// What is searched for.
struct Asked {
    question: String,
    /// Other words, when the person asked for a wider search.
    terms: Vec<String>,
    /// The follow-up as the AI made it stand alone.
    standalone: Value,
}

fn understand(session: &mut Session, limit: &Limit, turn: &Value, say: &impl Fn(Value)) -> Result<Asked> {
    let request = &turn["request"];
    let conversation = request.get("conversation_id").unwrap_or(&turn["question_id"]).as_str().context("bad_input")?;
    session.begin(conversation, &turn["history"], request.get("widen").is_some());
    let mut asked = Asked { question: request["question"].as_str().context("bad_input")?.into(), terms: vec![], standalone: Value::Null };
    if let Some(original) = request["widen"].as_str() {
        let entry = turn["history"].as_array().and_then(|h| h.iter().find(|e| e["question_id"] == original));
        if let Some(q) = entry.and_then(|e| e["standalone"].as_str()) {
            asked.question = q.into();
        }
        let task = format!("{WIDEN}\n{}", asked.question);
        asked.terms = session.call(&task, limit, |v| Ok(serde_json::from_value(v["words"].clone())?)).unwrap_or_default();
    } else if request.get("conversation_id").is_some() {
        say(json!({"step":"understand"}));
        let rewritten = session.call(&format!("{REWRITE}\n{}", asked.question), limit, |v| {
            Ok(v["standalone"].as_str().filter(|q| !q.trim().is_empty()).context("empty")?.to_owned())
        });
        if let Ok(q) = rewritten {
            asked.standalone = json!(q);
            asked.question = q;
        }
    }
    Ok(asked)
}

/// One search and its answer, and whether only the words were searched.
fn once(database: &Database, session: &mut Session, limit: &Limit, turn: &Value, asked: &Asked, say: &impl Fn(Value)) -> Result<(Value, bool)> {
    let request = &turn["request"];
    let id = &turn["question_id"];
    let mut step = json!({"step":"search"});
    if !asked.standalone.is_null() {
        step["standalone"] = asked.standalone.clone();
    }
    say(step);
    let (found, ranked) = search(database, &asked.question, &asked.terms)?;
    let mut answer = json!({"question_id":id,"conversation_id":request.get("conversation_id").unwrap_or(id),
        "database_version":ranked["database_version"],"read_up_to":ranked["read_up_to"],"status":"no_match",
        "ai_program":null,"sentences":[],"sources":[],"found":[],"can_widen":false});
    if found.picked.is_empty() {
        return Ok((answer, found.words_only));
    }
    say(json!({"step":"write","documents":ranked["documents"]}));
    let written = match write(database, session, limit, &asked.question, &found, &ranked) {
        // a passage that did not come from the file server is no failure of the AI
        Err(e) if e.is::<Trouble>() => return Err(e),
        written => written.ok().filter(|_| limit.check().is_ok()),
    };
    if let Some((d, places)) = written {
        let program = session.program();
        if d.found {
            say(json!({"step":"check"}));
            let (sentences, sources) = checked(&database.store, session, limit, d, &places)?;
            if limit.check().is_ok() {
                answer["status"] = json!("answered");
                answer["sentences"] = json!(sentences);
                answer["sources"] = json!(sources);
                answer["ai_program"] = json!(program);
                session.remember(&request["question"], &asked.standalone, &answer);
                return Ok((answer, found.words_only));
            }
        } else {
            answer["status"] = json!("not_in_passages");
            answer["ai_program"] = json!(program);
            answer["can_widen"] = json!(request.get("widen").is_none());
        }
    }
    if answer["ai_program"].is_null() {
        say(json!({"attempted":session.program()}));
        answer["status"] = json!(if limit.check().is_err() { "ai_late" } else { "ai_failed" });
    } else {
        session.remember(&request["question"], &asked.standalone, &answer);
    }
    let mut documents = ranked["documents"].clone();
    for d in documents.as_array_mut().unwrap() {
        for k in ["copies", "rank", "passages"] {
            d.as_object_mut().unwrap().remove(k);
        }
    }
    answer["found"] = documents;
    Ok((answer, found.words_only))
}

#[cfg(test)]
#[allow(dead_code)]
#[path = "../../parts/tests/office/mod.rs"]
mod office;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shared_passage_is_written_once() {
        let (mut input, mut places) = (String::new(), HashMap::new());
        for (doc, text) in [(1, "별 빛"), (2, "하늘"), (3, "별 빛"), (4, "별 빛")] {
            add(&mut input, &mut places, Place { doc_id: doc, document: 0, start: 0, text: text.into() });
        }
        assert_eq!(input, "S1 별 빛\nS2 하늘\nS3 (the same passage as in S1)\nS4 (the same passage as in S1)\n");
        assert_eq!((places["S4"].doc_id, places["S4"].text.as_str()), (4, "별 빛"));
    }

    #[test]
    fn removes_inexact_quote_without_losing_the_passage() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let sky = office::Paper { path: "share/sky/sky.txt".into(), part: None, date: None, passages: vec!["별 빛".into()] };
        let doc_id = sky.id();
        office::database(&dir.path().join("working.sqlite"), &[office::papers(100, 1), vec![sky]].concat(), 0)?;
        let packed = Packed::open(office::received(dir.path())?)?;
        let document = packed.document(doc_id)?;
        let places = HashMap::from([("S1".into(), Place { doc_id, document, start: 0, text: "별 빛".into() })]);
        let d = draft(
            json!({"found":true,"sentences":[
                {"text":"첫 문장","citations":[{"source":"S1","text":"별빛"}]},
                {"text":"둘째 문장","citations":[{"source":"S1","text":"빛"}]}
            ]}),
            &places,
        )?;
        let expired = Limit { until: Instant::now(), stopped: &AtomicBool::new(false) };
        let (sentences, sources) = checked(&packed, &mut Session::default(), &expired, d, &places)?;
        assert_eq!(sources.len(), 1);
        assert_eq!(sentences[0]["checked"], false);
        assert!(sentences[0]["citations"][0]["quote"].is_null());
        assert_eq!(sentences[0]["citations"][0]["passage"]["byte_length"], 7);
        assert_eq!(sentences[1]["citations"][0]["quote"]["start_byte"], 4);
        Ok(())
    }

    #[test]
    fn exact_quote_prefers_cited_passage_and_keeps_utf8_offsets() {
        let p = Place { doc_id: 1, document: 0, start: 6, text: "별 빛".into() };
        assert_eq!(locate(&p, "별 빛", "별   별 빛"), Some(6));
        assert_eq!(locate(&p, "별빛", "별   별 빛"), None);
        // a line break inside a table cell is part of the text a quote must match
        let table = "| 1층<br>주차장 | 2층 |";
        let p = Place { doc_id: 1, document: 0, start: 0, text: table.into() };
        assert_eq!(locate(&p, "1층<br>주차장", table), Some(2));
        assert_eq!(locate(&p, "1층 주차장", table), None);
        assert!(
            draft(
                json!({"found":true,"sentences":[{"text":"답","citations":[{"source":"S99"}]}]}),
                &HashMap::new()
            )
            .is_err()
        );
    }
}
