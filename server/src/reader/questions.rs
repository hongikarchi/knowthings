//! What the log of questions tells: conversations, one of them, or the questions that fit a search.

use serde_json::{Value, json};

use crate::shared::daily::day;
use crate::shared::fault::{BAD_INPUT, Fault, NOT_FOUND, fault};

/// How many questions a page holds.
const PAGE: usize = 100;

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default()
}

/// The conversations of a person, the latest first. `all` has the latest question first.
pub fn conversations(all: &[Value], person: &str) -> Value {
    let mut groups: Vec<Value> = Vec::new();
    for entry in all.iter().filter(|entry| entry["person"] == person) {
        let id = &entry["conversation_id"];
        match groups.iter_mut().find(|group| group["conversation_id"] == *id) {
            Some(group) => {
                group["title"] = entry["question"].clone();
                group["count"] = (group["count"].as_u64().unwrap_or_default() + 1).into();
            }
            None => groups.push(json!({
                "conversation_id": id, "title": entry["question"], "last": entry["asked_at"], "count": 1,
            })),
        }
    }
    json!({ "conversations": groups })
}

/// A conversation from its first question on.
pub fn history(all: Vec<Value>, person: &str, id: &str) -> Result<Vec<Value>, Fault> {
    let own = |entry: &Value| entry["person"] == person && entry["conversation_id"] == id;
    let entries: Vec<Value> = all.into_iter().rev().filter(own).collect();
    if entries.is_empty() { Err(fault(NOT_FOUND)) } else { Ok(entries) }
}

/// The questions that fit, a page from the cursor on.
pub fn page(all: Vec<Value>, filter: &Value) -> Result<Value, Fault> {
    let asked = |key: &str| Some(text(filter, key)).filter(|value| !value.is_empty());
    let words = asked("text").map(str::to_lowercase);
    let fits = |entry: &Value| {
        let holds = |words: &String| {
            let said = entry["sentences"].as_array().into_iter().flatten().map(|sentence| text(sentence, "text"));
            [text(entry, "question")].into_iter().chain(said).any(|said| said.to_lowercase().contains(words))
        };
        asked("question_id").is_none_or(|id| entry["question_id"] == id)
            && asked("from").is_none_or(|from| *day(text(entry, "asked_at")) >= *from)
            && asked("to").is_none_or(|to| *day(text(entry, "asked_at")) <= *to)
            && asked("person").is_none_or(|person| entry["person"] == person)
            && asked("rating").is_none_or(|rating| entry["rating"].as_str().unwrap_or("none") == rating)
            && words.as_ref().is_none_or(holds)
    };
    let mut entries: Vec<Value> = all.into_iter().filter(fits).collect();
    if let Some(cursor) = filter.get("cursor") {
        let start = entries.iter().position(|entry| entry["question_id"] == *cursor);
        entries.drain(..start.ok_or_else(|| fault(BAD_INPUT))?);
    }
    let next = entries.get(PAGE).map_or(Value::Null, |entry| entry["question_id"].clone());
    entries.truncate(PAGE);
    Ok(json!({ "entries": entries, "next_cursor": next }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_goes_on_from_its_cursor_and_words_are_found_in_question_and_answer() {
        let entry = |id: usize| {
            json!({
                "question_id": id.to_string(), "question": "Where is the Forest?", "sentences": [{ "text": format!("Stelle {id}") }],
                "asked_at": "2026-01-01T03:00:00.000Z", "person": "a", "rating": null,
            })
        };
        let all: Vec<Value> = (0..250).map(entry).collect();
        let first = page(all.clone(), &json!({ "text": "FOREST", "rating": "none" })).unwrap();
        assert_eq!((first["entries"].as_array().unwrap().len(), &first["next_cursor"]), (PAGE, &json!("100")));
        let last = page(all.clone(), &json!({ "cursor": "200", "text": "" })).unwrap();
        assert_eq!((last["entries"].as_array().unwrap().len(), &last["next_cursor"]), (50, &Value::Null));
        assert_eq!(page(all.clone(), &json!({ "text": "stelle 249" })).unwrap()["entries"], json!([entry(249)]));
        assert!(page(all.clone(), &json!({ "cursor": "none" })).unwrap_err().is("bad_input"));
        let day = day("2026-01-01T03:00:00.000Z");
        assert_eq!(page(all.clone(), &json!({ "from": day, "to": day })).unwrap()["next_cursor"], "100");
        for none in [
            json!({ "from": "2026-01-03" }),
            json!({ "to": "2025-12-30" }),
            json!({ "person": "b" }),
            json!({ "rating": "bad" }),
        ] {
            assert_eq!(page(all.clone(), &none).unwrap()["entries"], json!([]), "{none}");
        }
    }
}
