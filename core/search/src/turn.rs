use crate::{
    Database, catalog,
    session::{Limit, Session},
};
use anyhow::{Context, Result, ensure};
use search::answer::{CORRECTION, MORE_RULE, Quote, WIDEN};
use search::reader::{SearchResult, same_passage};
use search::settings::Settings;
use search::store::WorkingDatabase;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;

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
    doc: i64,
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

fn sources(headers: &HashMap<i64, String>, ranked: &Value) -> (String, HashMap<String, Place>) {
    let mut input = String::new();
    let mut places = HashMap::new();
    for doc in ranked["documents"].as_array().unwrap() {
        let id = doc["doc_id"].as_i64().unwrap();
        input.push_str(&headers[&id]);
        for p in doc["passages"].as_array().unwrap() {
            add(
                &mut input,
                &mut places,
                Place {
                    doc: id,
                    start: p["start_byte"].as_u64().unwrap() as usize,
                    text: p["text"].as_str().unwrap().into(),
                },
            );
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
    store: &WorkingDatabase,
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
        if let std::collections::hash_map::Entry::Vacant(e) = docs.entry(p.doc) {
            e.insert(store.document_text(p.doc)?);
        }
        if let Some(text) = &q.text
            && locate(p, text, &docs[&p.doc]).is_none()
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
            let n = match sources.iter().position(|s| s["doc_id"] == p.doc) {
                Some(i) => i + 1,
                None => {
                    ensure!(sources.len() < max_sources, "too many sources");
                    let mut source = catalog::reference(store.catalogue(), p.doc)?;
                    source["number"] = json!(sources.len() + 1);
                    sources.push(source);
                    sources.len()
                }
            };
            let mut range = json!({"start_byte":p.start,"byte_length":p.text.len()});
            let mut quote = Value::Null;
            if let Some(t) = q.text {
                if let Some(at) = locate(p, &t, &docs[&p.doc]) {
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
    let (mut input, mut places) = sources(&found.headers, ranked);
    if let Some(f) = &found.project_facts {
        input.push_str(&format!("Project context (cite the document passages): {f}\n"));
    }
    if found.weak_match {
        input.push_str("Both search signals are weak.\n");
    }
    let task = format!("{ANSWER}{MORE_RULE}\nQuestion: {question}\n{input}");
    let mut d = session.call(&task, limit, |v| draft(v, &places))?;
    if !d.more.is_empty() {
        let mut more = String::new();
        {
            let store = database.store()?;
            let mut seen = Vec::new();
            for key in &d.more {
                let Some(doc) = places.get(key).map(|p| p.doc) else { continue };
                if seen.contains(&doc) {
                    continue;
                }
                seen.push(doc);
                more.push_str(&found.headers[&doc]);
                for &passage in found.next.get(&doc).into_iter().flatten() {
                    let passage_id = passage as i64 + 1;
                    let start = store.start_byte(doc, passage_id)?;
                    add(
                        &mut more,
                        &mut places,
                        Place {
                            doc,
                            start,
                            text: store.passage_text(passage_id)?,
                        },
                    );
                }
                if seen.len() == Settings::default().more_documents {
                    break;
                }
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

pub fn answer(database: &Database, session: &mut Session, limit: &Limit, turn: &Value, progress: impl Fn(Value)) -> Result<Value> {
    let request = &turn["request"];
    let id = turn["question_id"].as_str().unwrap();
    let conversation = request["conversation_id"].as_str().unwrap_or(id);
    session.begin(conversation, &turn["history"], request.get("widen").is_some());
    let mut question = request["question"].as_str().unwrap().to_owned();
    let widen = request["widen"].as_str();
    let mut search = json!({"step":"search"});
    let mut terms = vec![];
    if let Some(original) = widen {
        if let Some(entry) = turn["history"]
            .as_array()
            .and_then(|h| h.iter().find(|e| e["question_id"] == original))
            && let Some(q) = entry["standalone"].as_str()
        {
            question = q.into();
        }
        terms = session
            .call(&format!("{WIDEN}\n{question}"), limit, |v| {
                Ok(serde_json::from_value(v["words"].clone())?)
            })
            .unwrap_or_default();
    } else if request.get("conversation_id").is_some() {
        progress(json!({"step":"understand"}));
        if let Ok(q) = session.call(&format!("{REWRITE}\n{question}"), limit, |v| {
            Ok(v["standalone"]
                .as_str()
                .filter(|q| !q.trim().is_empty())
                .context("empty")?
                .to_owned())
        }) {
            question = q;
            search["standalone"] = json!(question);
        }
    }
    progress(search.clone());
    let (found, ranked) = database.search(&question, &terms)?;
    let mut answer = json!({"question_id":id,"conversation_id":conversation,"database_version":database.version,
        "read_up_to":ranked["read_up_to"],"status":"no_match","ai_program":null,"sentences":[],"sources":[],"found":[],"can_widen":false});
    if found.picked.is_empty() {
        return Ok(answer);
    }
    progress(json!({"step":"write","documents":ranked["documents"]}));
    let result = write(database, session, limit, &question, &found, &ranked);
    if let Ok((d, places)) = result
        && limit.check().is_ok()
    {
        let program = session.program();
        if d.found {
            progress(json!({"step":"check"}));
            let (sentences, sources) = checked(&database.store()?, session, limit, d, &places)?;
            if limit.check().is_ok() {
                answer["status"] = json!("answered");
                answer["sentences"] = json!(sentences);
                answer["sources"] = json!(sources);
                answer["ai_program"] = json!(program);
                session.remember(&request["question"], &search["standalone"], &answer);
                return Ok(answer);
            }
        } else {
            answer["status"] = json!("not_in_passages");
            answer["ai_program"] = json!(program);
            answer["can_widen"] = json!(widen.is_none());
        }
    }
    if answer["ai_program"].is_null() {
        progress(json!({"attempted":session.program()}));
        answer["status"] = json!(if limit.check().is_err() { "ai_late" } else { "ai_failed" });
    } else {
        session.remember(&request["question"], &search["standalone"], &answer);
    }
    answer["found"] = Value::Array(
        ranked["documents"]
            .as_array()
            .unwrap()
            .iter()
            .cloned()
            .map(|mut d| {
                for k in ["copies", "rank", "passages"] {
                    d.as_object_mut().unwrap().remove(k);
                }
                d
            })
            .collect(),
    );
    Ok(answer)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_shared_passage_is_written_once() {
        let (mut input, mut places) = (String::new(), HashMap::new());
        for (doc, text) in [(1, "별 빛"), (2, "하늘"), (3, "별 빛"), (4, "별 빛")] {
            add(&mut input, &mut places, Place { doc, start: 0, text: text.into() });
        }
        assert_eq!(input, "S1 별 빛\nS2 하늘\nS3 (the same passage as in S1)\nS4 (the same passage as in S1)\n");
        assert_eq!((places["S4"].doc, places["S4"].text.as_str()), (4, "별 빛"));
    }

    #[test]
    fn removes_inexact_quote_without_losing_the_passage() -> Result<()> {
        let db = rusqlite::Connection::open_in_memory()?;
        db.execute_batch(include_str!("../../../contracts/database.sql"))?;
        db.execute_batch(
            "INSERT INTO meta VALUES('layout_version','2');
            INSERT INTO file VALUES(1,NULL,'sky.txt','','sky.txt','txt',7,'2026-01-01T00:00:00Z','read',NULL,NULL,NULL);
            INSERT INTO document_text VALUES(1,3,7);
            INSERT INTO document VALUES(1,1,NULL,NULL,NULL,NULL,'txt',NULL,1,1,NULL);
            INSERT INTO passage VALUES(1,'별 빛');
            INSERT INTO passage_place VALUES(1,0,1);",
        )?;
        let places = HashMap::from([(
            "S1".into(),
            Place {
                doc: 1,
                start: 0,
                text: "별 빛".into(),
            },
        )]);
        let d = draft(
            json!({"found":true,"sentences":[
                {"text":"첫 문장","citations":[{"source":"S1","text":"별빛"}]},
                {"text":"둘째 문장","citations":[{"source":"S1","text":"빛"}]}
            ]}),
            &places,
        )?;
        let expired = Limit {
            until: std::time::Instant::now(),
            cancelled: false.into(),
        };
        let (sentences, sources) = checked(&WorkingDatabase::new(db)?, &mut Session::default(), &expired, d, &places)?;
        assert_eq!(sources.len(), 1);
        assert_eq!(sentences[0]["checked"], false);
        assert!(sentences[0]["citations"][0]["quote"].is_null());
        assert_eq!(sentences[0]["citations"][0]["passage"]["byte_length"], 7);
        assert_eq!(sentences[1]["citations"][0]["quote"]["start_byte"], 4);
        Ok(())
    }
    #[test]
    fn exact_quote_prefers_cited_passage_and_keeps_utf8_offsets() {
        let p = Place {
            doc: 1,
            start: 6,
            text: "별 빛".into(),
        };
        assert_eq!(locate(&p, "별 빛", "별   별 빛"), Some(6));
        assert_eq!(locate(&p, "별빛", "별   별 빛"), None);
        assert!(
            draft(
                json!({"found":true,"sentences":[{"text":"답","citations":[{"source":"S99"}]}]}),
                &HashMap::new()
            )
            .is_err()
        );
    }
}
