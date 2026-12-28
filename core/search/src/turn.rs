//! One question, from its request to its checked answer.
use std::collections::HashMap;
use std::collections::hash_map::Entry;
use std::sync::Mutex;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

use anyhow::{Context, Result, bail, ensure};
use parts::Trouble;
use search::answer::{CORRECTION, MORE_RULE, Quote, WIDEN, finished_sentences};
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

/// Whether a sentence says something and names passages that were given.
fn cited(s: &Sentence, places: &HashMap<String, Place>) -> bool {
    !s.text.trim().is_empty() && !s.citations.is_empty() && s.citations.iter().all(|q| places.contains_key(&q.source))
}

fn draft(v: Value, places: &HashMap<String, Place>) -> Result<Draft> {
    let d: Draft = serde_json::from_value(v)?;
    if d.found {
        ensure!(!d.sentences.is_empty() && d.sentences.iter().all(|s| cited(s, places)), "missing citation");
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

/// The sentences of an answer that are checked and passed on. They stay as they are whatever comes after them.
struct Written<'a> {
    store: &'a Packed,
    say: &'a dyn Fn(Value),
    docs: HashMap<u32, String>,
    sentences: Vec<Value>,
    sources: Vec<Value>,
    /// A sentence waits for the end of the writing, and those after it wait with it.
    held: bool,
}

impl Written<'_> {
    fn exact(&mut self, q: &Quote, places: &HashMap<String, Place>) -> Result<bool> {
        let p = &places[&q.source];
        if let Entry::Vacant(e) = self.docs.entry(p.document) {
            e.insert(self.store.document_text(p.document)?);
        }
        Ok(q.text.as_ref().is_none_or(|text| locate(p, text, &self.docs[&p.document]).is_some()))
    }

    /// Passes on a sentence when all its quotes are in their documents.
    fn pass(&mut self, s: &Sentence, places: &HashMap<String, Place>) -> Result<bool> {
        for q in &s.citations {
            if !self.exact(q, places)? {
                return Ok(false);
            }
        }
        self.add(s, places)?;
        Ok(true)
    }

    /// Passes on a sentence, without the quotes that are not in their documents.
    fn add(&mut self, s: &Sentence, places: &HashMap<String, Place>) -> Result<()> {
        let mut citations = Vec::new();
        let mut valid = true;
        for q in &s.citations {
            let p = &places[&q.source];
            let n = match self.sources.iter().position(|s| s["doc_id"] == p.doc_id) {
                Some(i) => i + 1,
                None => {
                    ensure!(self.sources.len() < Settings::default().max_sources, "too many sources");
                    let mut source = archive::reference(self.store, p.document)?;
                    source["number"] = json!(self.sources.len() + 1);
                    self.sources.push(source);
                    self.sources.len()
                }
            };
            let mut range = json!({"start_byte":p.start,"byte_length":p.text.len()});
            let mut quote = Value::Null;
            if let Some(t) = &q.text {
                if let Some(at) = locate(p, t, &self.docs[&p.document]) {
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
        let sentence = json!({"text":s.text,"checked":valid,"citations":citations});
        (self.say)(json!({"step":"write","sentence":sentence,"sources":self.sources}));
        self.sentences.push(sentence);
        Ok(())
    }

    /// Passes on what is finished in a reply still being written.
    fn hear(&mut self, reply: &str, places: &HashMap<String, Place>) -> Result<()> {
        if reply.is_empty() {
            ensure!(self.sentences.is_empty(), "an answer that is shown cannot start again");
            self.held = false;
        }
        if self.held {
            return Ok(());
        }
        for s in finished_sentences::<Sentence>(reply).iter().skip(self.sentences.len()) {
            // what goes wrong here comes up again at the end of the writing
            if !cited(s, places) || !self.pass(s, places).unwrap_or(false) {
                self.held = true;
                break;
            }
        }
        Ok(())
    }

    /// Passes on the rest of a finished answer, after one call to correct its quotes when some are wrong.
    fn finish(&mut self, d: Draft, places: &HashMap<String, Place>, session: &mut Session, limit: &Limit) -> Result<()> {
        let mut rest = d.sentences.into_iter().skip(self.sentences.len()).peekable();
        while let Some(s) = rest.peek()
            && self.pass(s, places)?
        {
            rest.next();
        }
        let mut rest: Vec<Sentence> = rest.collect();
        if rest.is_empty() {
            return Ok(());
        }
        let mut missing = Vec::new();
        let mut prompt = String::new();
        for q in rest.iter_mut().flat_map(|s| &mut s.citations) {
            if !self.exact(q, places)? {
                prompt.push_str(&format!("{}\nPassage: {}\n", serde_json::to_string(q)?, places[&q.source].text));
                missing.push(q);
            }
        }
        if let Ok(fixes) = session.call(&format!("{CORRECTION}\n{prompt}"), limit, |v| {
            Ok(serde_json::from_value::<Vec<Quote>>(v["quotes"].clone())?)
        }) {
            for (q, fix) in missing.into_iter().zip(fixes) {
                if q.source == fix.source && fix.text.is_some() {
                    q.text = fix.text;
                }
            }
        }
        limit.check()?;
        rest.iter().try_for_each(|s| self.add(s, places))
    }

    /// Has the answer written and passes it on. False when the passages do not hold it.
    fn write(&mut self, session: &mut Session, limit: &Limit, question: &str, found: &SearchResult, ranked: &Value) -> Result<bool> {
        let (mut input, mut places) = sources(found, ranked);
        if let Some(f) = &found.project_facts {
            input.push_str(&format!("Project context (cite the document passages): {f}\n"));
        }
        if found.weak_match {
            input.push_str("Both search signals are weak.\n");
        }
        let task = format!("{ANSWER}{MORE_RULE}\nQuestion: {question}\n{input}");
        let mut d = session.call_heard(&task, "", limit, &mut |reply| self.hear(reply, &places), |v| draft(v, &places))?;
        if !d.found && !d.more.is_empty() {
            let (mut more, mut seen) = (String::new(), Vec::new());
            for key in &d.more {
                let Some(&Place { doc_id, document, .. }) = places.get(key) else { continue };
                if seen.contains(&doc_id) {
                    continue;
                }
                seen.push(doc_id);
                more.push_str(&found.headers[&doc_id]);
                let next = found.next.get(&doc_id).map_or(&[][..], |next| next);
                let (starts, passages) = (self.store.starts(document)?, self.store.passages(document));
                for (passage, text) in next.iter().zip(self.store.texts(next)?) {
                    let at = passages.iter().position(|p| p == passage).context("no such passage")?;
                    add(&mut more, &mut places, Place { doc_id, document, start: starts[at], text });
                }
                if seen.len() == Settings::default().more_documents {
                    break;
                }
            }
            d = session.call_heard(
                &format!("{ANSWER}\nAnswer now, no further requests. Question: {question}\nAdditional passages:\n{more}"),
                &input,
                limit,
                &mut |reply| self.hear(reply, &places),
                |v| draft(v, &places),
            )?;
        }
        if d.found {
            (self.say)(json!({"step":"check"}));
            self.finish(d, &places, session, limit)?;
        }
        Ok(!self.sentences.is_empty())
    }
}

/// How an answer ended, its sentences and its sources.
type Ended = (&'static str, Vec<Value>, Vec<Value>);

/// Has the answer written, each sentence passed on as soon as it is checked. An answer that ends early keeps what
/// was passed on.
fn compose(
    store: &Packed,
    session: &mut Session,
    limit: &Limit,
    question: &str,
    found: &SearchResult,
    ranked: &Value,
    say: &dyn Fn(Value),
) -> Result<Ended> {
    let mut written = Written { store, say, docs: HashMap::new(), sentences: vec![], sources: vec![], held: false };
    let status = match written.write(session, limit, question, found, ranked) {
        // a passage that did not come from the file server is no failure of the AI
        Err(e) if e.is::<Trouble>() => return Err(e),
        Ok(true) => "answered",
        Ok(false) => "not_in_passages",
        Err(_) if limit.check().is_err() => "ai_late",
        Err(_) => "ai_failed",
    };
    Ok((status, written.sentences, written.sources))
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
    // the first answer stays whole until this one is
    let say = |progress: Value| {
        if progress.get("sentence").is_none() {
            say(progress);
        }
    };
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
    session.prepare(Some(conversation));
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
    let mut step = json!({"step":"write","documents":ranked["documents"],"database_version":ranked["database_version"]});
    if found.words_only {
        step["words_only"] = true.into();
    }
    say(step);
    let (status, sentences, sources) = compose(&database.store, session, limit, &asked.question, &found, &ranked, say)?;
    answer["status"] = json!(status);
    answer["sentences"] = json!(sentences);
    answer["sources"] = json!(sources);
    if ["answered", "not_in_passages"].contains(&status) {
        answer["ai_program"] = json!(session.program());
        session.remember(&request["question"], &asked.standalone, &answer);
    } else {
        say(json!({"attempted":session.program()}));
    }
    if status == "answered" {
        return Ok((answer, found.words_only));
    }
    answer["can_widen"] = json!(status == "not_in_passages" && request.get("widen").is_none());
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
    use search::reader::Picked;

    use super::*;
    use crate::session::{reply, scripted};

    #[test]
    fn a_shared_passage_is_written_once() {
        let (mut input, mut places) = (String::new(), HashMap::new());
        for (doc, text) in [(1, "별 빛"), (2, "하늘"), (3, "별 빛"), (4, "별 빛")] {
            add(&mut input, &mut places, Place { doc_id: doc, document: 0, start: 0, text: text.into() });
        }
        assert_eq!(input, "S1 별 빛\nS2 하늘\nS3 (the same passage as in S1)\nS4 (the same passage as in S1)\n");
        assert_eq!((places["S4"].doc_id, places["S4"].text.as_str()), (4, "별 빛"));
    }

    /// A made-up office with one paper of these passages, all of them found for the question, and what came of the
    /// lines the AI program writes: the sentences that were passed on, and the answer.
    fn composed(passages: &[&str], lines: Vec<Value>, seconds: f64) -> Result<(Vec<Value>, Ended)> {
        let dir = tempfile::tempdir()?;
        let passages = passages.iter().map(|p| p.to_string()).collect();
        let sky = office::Paper { path: "share/sky/sky.txt".into(), part: None, date: None, passages };
        let doc_id = sky.id();
        office::database(&dir.path().join("working.sqlite"), &[office::papers(100, 1), vec![sky]].concat(), 0)?;
        let packed = Packed::open(office::received(dir.path())?)?;
        let document = packed.document(doc_id)?;
        let ids = packed.passages(document);
        let texts = packed.texts(ids)?;
        let picked = |i: usize| Picked { doc_id, document, passage: ids[i], position: i, text: texts[i].clone() };
        let found = SearchResult {
            weak_match: false,
            words_only: false,
            ranked: vec![document],
            picked: vec![picked(0)],
            headers: HashMap::from([(doc_id, "sky\n".into())]),
            chars: 0,
            project_facts: None,
            word_list: vec![],
            meaning_list: vec![],
            top_project: None,
            next: HashMap::from([(doc_id, ids[1..].to_vec())]),
            timings: Default::default(),
        };
        let ranked = archive::ranked(&packed, &found)?;
        let limit = Limit { until: Instant::now() + Duration::from_secs_f64(seconds), stopped: &AtomicBool::new(false) };
        let events = std::cell::RefCell::new(Vec::new());
        let say = |p: Value| events.borrow_mut().push(p);
        let answer = compose(&packed, &mut scripted(&lines), &limit, "", &found, &ranked, &say)?;
        Ok((events.into_inner(), answer))
    }

    /// The sentences that were passed on, in order.
    fn passed(events: &[Value]) -> Vec<Value> {
        events.iter().filter_map(|e| e.get("sentence")).cloned().collect()
    }

    const START: &str = r#"{"found":true,"sentences":["#;
    const FIRST: &str = r#"{"text":"첫 문장","citations":[{"source":"S1","text":"별 빛"}]}"#;
    const WRONG: &str = r#"{"text":"틀린 문장","citations":[{"source":"S1","text":"별빛"}]}"#;
    const LAST: &str = r#"{"text":"끝 문장","citations":[{"source":"S1","text":"빛"}]}"#;

    #[test]
    fn a_sentence_is_passed_on_before_the_answer_is_complete() -> Result<()> {
        // the program writes no further than into the second sentence
        let mut lines = reply(&[START, FIRST, ",", &LAST[..20]]);
        lines.pop();
        let (events, (status, sentences, sources)) = composed(&["별 빛"], lines, 0.5)?;
        assert_eq!(status, "ai_late");
        assert_eq!((sentences.len(), sources.len()), (1, 1));
        assert_eq!(sentences, passed(&events));
        assert_eq!(events[0]["sources"], json!(sources));
        assert_eq!(sentences[0]["citations"][0], json!({"source":1,"quote":{"text":"별 빛","start_byte":0},"passage":{"start_byte":0,"byte_length":7}}));
        Ok(())
    }

    #[test]
    fn a_sentence_with_a_wrong_quote_waits_for_its_correction_and_the_next_waits_too() -> Result<()> {
        let answer = [START, FIRST, ",", WRONG, ",", LAST, "]}"];
        let corrected = |text: &str| [reply(&answer), reply(&[&json!({"quotes":[{"source":"S1","text":text}]}).to_string()])].concat();
        let (events, (status, sentences, _)) = composed(&["별 빛"], corrected("별 빛"), 5.0)?;
        assert_eq!(status, "answered");
        let steps: Vec<_> = events.iter().map(|e| e["sentence"]["text"].as_str().unwrap_or(e["step"].as_str().unwrap())).collect();
        assert_eq!(steps, ["첫 문장", "check", "틀린 문장", "끝 문장"]);
        assert_eq!(sentences, passed(&events));
        assert!(sentences.iter().all(|s| s["checked"] == true));
        assert_eq!(sentences[1]["citations"][0]["quote"]["text"], "별 빛");

        // still not in the document: the quote goes, the passage stays
        let (events, (_, sentences, _)) = composed(&["별 빛"], corrected("달빛"), 5.0)?;
        assert_eq!(sentences, passed(&events));
        assert_eq!(sentences[1]["checked"], false);
        assert_eq!(sentences[1]["citations"][0], json!({"source":1,"quote":null,"passage":{"start_byte":0,"byte_length":7}}));
        assert_eq!(sentences[2]["citations"][0]["quote"]["start_byte"], 4);

        // the correction does not come in time: what is out stays, what was held back never shows
        let (events, (status, sentences, _)) = composed(&["별 빛"], reply(&answer), 0.5)?;
        assert_eq!((status, sentences.len(), passed(&events).len()), ("ai_late", 1, 1));
        Ok(())
    }

    #[test]
    fn nobody_starts_over_once_a_sentence_is_out() -> Result<()> {
        // a sentence without a source breaks the form
        let broken = reply(&[START, FIRST, r#",{"text":"근거 없는 문장","citations":[]}]}"#]);
        // the program begins its reply again
        let mut again = reply(&[START, FIRST]);
        again.truncate(again.len() - 1);
        again.extend(reply(&[START, LAST, "]}"]));
        for lines in [broken, again] {
            let (events, (status, sentences, sources)) = composed(&["별 빛"], lines, 5.0)?;
            assert_eq!((status, sentences.len(), sources.len()), ("ai_failed", 1, 1));
            assert_eq!(sentences, passed(&events));
            assert_eq!(sentences[0]["text"], "첫 문장");
        }
        Ok(())
    }

    #[test]
    fn a_request_for_more_passages_shows_nothing_and_the_answer_after_it_does() -> Result<()> {
        let second = r#"{"text":"하늘 문장","citations":[{"source":"S2","text":"하늘"}]}"#;
        let lines = [reply(&[r#"{"found":false,"more":["S1"]}"#]), reply(&[START, second, "]}"])].concat();
        let (events, (status, sentences, _)) = composed(&["별 빛", "하늘"], lines, 5.0)?;
        assert_eq!(status, "answered");
        assert_eq!(sentences, passed(&events));
        assert_eq!(sentences[0]["citations"][0]["quote"]["start_byte"], 7);

        let (events, (status, sentences, _)) = composed(&["별 빛"], reply(&[r#"{"found":false}"#]), 5.0)?;
        assert_eq!((status, sentences.len(), events.len()), ("not_in_passages", 0, 0));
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
