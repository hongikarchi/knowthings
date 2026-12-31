//! The contracts, built into the programs. Each program reads its own set once, at its start.

use std::collections::HashMap;
use std::path::Path;
use std::sync::OnceLock;

use regex::Regex;
use serde_json::Value;

use super::schema::Schema;
use super::work::aside;
use super::{files, json};

/// A file's name and its text.
type File = (&'static str, &'static str);

#[macro_export]
macro_rules! contract {
    ($name:literal) => {
        ($name, include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../contracts/", $name)))
    };
}

const BOTH: [File; 5] = [
    contract!("reader.openapi.json"),
    contract!("question-log.schema.json"),
    contract!("diagnostics.schema.json"),
    contract!("parts.schema.json"),
    contract!("codex.json"),
];

struct Contracts {
    files: Vec<(&'static str, Value)>,
    patterns: HashMap<String, Regex>,
}

static CONTRACTS: OnceLock<Contracts> = OnceLock::new();

/// Reads what both programs need, and what this one needs besides.
pub fn load(own: &[File]) {
    CONTRACTS.get_or_init(|| {
        let read = |(name, text): &File| (*name, json::parse(text).expect("a contract is JSON"));
        let files: Vec<_> = BOTH.iter().chain(own).map(read).collect();
        let mut patterns = HashMap::new();
        files.iter().for_each(|(_, file)| find_patterns(file, &mut patterns));
        Contracts { files, patterns }
    });
}

fn find_patterns(value: &Value, found: &mut HashMap<String, Regex>) {
    match value {
        Value::Array(list) => list.iter().for_each(|one| find_patterns(one, found)),
        Value::Object(map) => {
            if let Some(Value::String(pattern)) = map.get("pattern") {
                // `\d` is one of ten digits here, not a digit of any script
                let ascii = Regex::new(&pattern.replace(r"\d", "[0-9]")).expect("a pattern of the contracts");
                found.insert(pattern.clone(), ascii);
            }
            map.values().for_each(|one| find_patterns(one, found));
        }
        _ => {}
    }
}

fn contracts() -> &'static Contracts {
    #[cfg(test)]
    load(&[contract!("core.schema.json"), contract!("admin.openapi.json")]);
    CONTRACTS.get().expect("the contracts are read at the start")
}

pub fn file(name: &str) -> &'static Value {
    let found = contracts().files.iter().find(|(one, _)| *one == name);
    &found.unwrap_or_else(|| panic!("this program has no {name}")).1
}

pub fn pattern(text: &str) -> &'static Regex {
    &contracts().patterns[text]
}

/// The schema at `file.json#/a/b`.
pub fn schema(reference: &str) -> Schema<'static> {
    Schema { file: &Value::Null, rule: &Value::Null }.at(reference)
}

pub fn error() -> Schema<'static> {
    schema("reader.openapi.json#/components/schemas/Error")
}

pub fn question_log() -> Schema<'static> {
    schema("question-log.schema.json#")
}

/// The name of the file that says which parts are published.
pub fn parts_pointer() -> &'static str {
    file("parts.schema.json")["title"].as_str().expect("a title")
}

/// Whether the office's folder is in reach and holds published parts.
pub async fn published(folder: String) -> bool {
    aside(move || Path::exists(&files::exact(&files::join(&folder, parts_pointer())))).await
}
