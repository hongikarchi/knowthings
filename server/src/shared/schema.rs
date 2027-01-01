//! Checks a value against a JSON schema of the contracts: the keywords that they use, in the order and with the wording
//! of ajv, which the AI programs have read from the start to correct their calls.

use serde_json::{Map, Value};

use super::contracts;

/// A part of a contract, with the file that its references are read from.
#[derive(Clone, Copy)]
pub struct Schema<'a> {
    pub file: &'a Value,
    pub rule: &'a Value,
}

/// Where a value does not fit, and what it must be.
type Problem = (String, String);

impl<'a> Schema<'a> {
    /// `#/a/b` of the own file, or `other.json#/a/b`.
    pub fn at(&self, reference: &str) -> Schema<'a> {
        let (file, pointer) = reference.split_once('#').unwrap_or((reference, ""));
        let file = if file.is_empty() { self.file } else { contracts::file(file) };
        let rule = file.pointer(pointer).unwrap_or_else(|| panic!("the contracts have no {reference}"));
        Schema { file, rule }
    }

    pub fn fits(&self, value: &Value) -> bool {
        self.problems(value).is_empty()
    }

    /// All that is wrong, in one sentence.
    pub fn wrong(&self, value: &Value) -> Option<String> {
        let problems = self.problems(value);
        let said = problems.iter().map(|(place, problem)| format!("data{place} {problem}"));
        (!problems.is_empty()).then(|| said.collect::<Vec<_>>().join(", "))
    }

    fn problems(&self, value: &Value) -> Vec<Problem> {
        let mut found = Vec::new();
        if let Value::Object(rules) = self.rule {
            self.check(rules, value, "", &mut found);
        }
        found
    }

    fn inner(&self, rule: &'a Value, value: &Value, place: &str, found: &mut Vec<Problem>) {
        match rule {
            Value::Object(rules) => Schema { file: self.file, rule }.check(rules, value, place, found),
            Value::Bool(false) => found.push((place.into(), "boolean schema is false".into())),
            _ => {}
        }
    }

    fn check(&self, rules: &'a Map<String, Value>, value: &Value, place: &str, found: &mut Vec<Problem>) {
        let types: Vec<&str> = match rules.get("type") {
            Some(Value::Array(types)) => types.iter().filter_map(Value::as_str).collect(),
            Some(one) => one.as_str().into_iter().collect(),
            None => vec![],
        };
        let wrong_type = !types.is_empty() && !types.iter().any(|name| is(name, value));
        // Where the one type has rules of its own, the type is told after the rules for every type.
        let own = |keys: &[&str]| keys.iter().any(|key| rules.contains_key(*key));
        let later = match types[..] {
            ["string"] => own(&["maxLength", "minLength", "pattern", "format"]),
            ["array"] => own(&["maxItems", "minItems", "items"]),
            ["object"] => own(&[
                "maxProperties",
                "minProperties",
                "required",
                "propertyNames",
                "additionalProperties",
                "properties",
            ]),
            _ => false,
        };
        let type_problem = || (place.to_owned(), format!("must be {}", types.join(",")));
        if wrong_type && !later {
            found.push(type_problem());
        }
        self.check_any(rules, value, place, found);
        if wrong_type && later {
            found.push(type_problem());
        }
        let mut tell = |problem: String| found.push((place.to_owned(), problem));
        let limit = |key: &str| rules.get(key).and_then(Value::as_u64).map(|limit| limit as usize);
        match value {
            Value::Number(number) => {
                let number = number.as_f64().unwrap_or(f64::NAN);
                if let Some(most) = rules.get("maximum").filter(|most| Some(number) > most.as_f64()) {
                    tell(format!("must be <= {most}"));
                }
                if let Some(least) = rules.get("minimum").filter(|least| Some(number) < least.as_f64()) {
                    tell(format!("must be >= {least}"));
                }
            }
            Value::String(text) => {
                if let Some(least) = limit("minLength").filter(|&least| text.chars().count() < least) {
                    tell(format!("must NOT have fewer than {least} characters"));
                }
                if let Some(pattern) = rules.get("pattern").and_then(Value::as_str)
                    && !contracts::pattern(pattern).is_match(text)
                {
                    tell(format!("must match pattern \"{pattern}\""));
                }
                if rules.get("format").is_some_and(|format| format == "date-time") && !is_date_time(text) {
                    tell("must match format \"date-time\"".into());
                }
            }
            Value::Array(list) => {
                if let Some(most) = limit("maxItems").filter(|&most| list.len() > most) {
                    tell(format!("must NOT have more than {most} items"));
                }
                if let Some(rule) = rules.get("items") {
                    for (i, one) in list.iter().enumerate() {
                        self.inner(rule, one, &format!("{place}/{i}"), found);
                    }
                }
            }
            Value::Object(map) => {
                if let Some(most) = limit("maxProperties").filter(|&most| map.len() > most) {
                    tell(format!("must NOT have more than {most} properties"));
                }
                if let Some(least) = limit("minProperties").filter(|&least| map.len() < least) {
                    tell(format!("must NOT have fewer than {least} properties"));
                }
                for key in
                    rules.get("required").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str)
                {
                    if !map.contains_key(key) {
                        tell(format!("must have required property '{key}'"));
                    }
                }
                self.check_keys(rules, map, place, found);
            }
            _ => {}
        }
    }

    /// The rules for a value of every type.
    fn check_any(&self, rules: &'a Map<String, Value>, value: &Value, place: &str, found: &mut Vec<Problem>) {
        if let Some(reference) = rules.get("$ref").and_then(Value::as_str) {
            let there = self.at(reference);
            there.inner(there.rule, value, place, found);
        }
        if rules.get("const").is_some_and(|one| one != value) {
            found.push((place.into(), "must be equal to constant".into()));
        }
        if rules.get("enum").and_then(Value::as_array).is_some_and(|all| !all.contains(value)) {
            found.push((place.into(), "must be equal to one of the allowed values".into()));
        }
        if let Some(Value::Array(branches)) = rules.get("oneOf") {
            let before = found.len();
            let mut fitting = 0;
            for rule in branches {
                let own = found.len();
                self.inner(rule, value, place, found);
                fitting += usize::from(found.len() == own);
                if fitting > 1 {
                    break;
                }
            }
            if fitting == 1 {
                found.truncate(before);
            } else {
                found.push((place.into(), "must match exactly one schema in oneOf".into()));
            }
        }
        for rule in rules.get("allOf").and_then(Value::as_array).into_iter().flatten() {
            self.inner(rule, value, place, found);
        }
    }

    fn check_keys(
        &self,
        rules: &'a Map<String, Value>,
        map: &Map<String, Value>,
        place: &str,
        found: &mut Vec<Problem>,
    ) {
        let below = |key: &str| format!("{place}/{}", key.replace('~', "~0").replace('/', "~1"));
        if let Some(rule) = rules.get("propertyNames") {
            for key in map.keys() {
                let before = found.len();
                self.inner(rule, &Value::from(key.as_str()), place, found);
                if found.len() > before {
                    found.push((place.into(), "property name must be valid".into()));
                }
            }
        }
        let named = rules.get("properties").and_then(Value::as_object);
        if let Some(rule) = rules.get("additionalProperties") {
            for (key, value) in map.iter().filter(|(key, _)| !named.is_some_and(|named| named.contains_key(*key))) {
                if rule == false {
                    found.push((place.into(), "must NOT have additional properties".into()));
                } else {
                    self.inner(rule, value, &below(key), found);
                }
            }
        }
        for (key, rule) in named.into_iter().flatten() {
            if let Some(value) = map.get(key) {
                self.inner(rule, value, &below(key), found);
            }
        }
    }
}

fn is(name: &str, value: &Value) -> bool {
    match name {
        "null" => value.is_null(),
        "boolean" => value.is_boolean(),
        "number" => value.is_number(),
        "integer" => value.as_f64().is_some_and(|number| number.fract() == 0.0),
        "string" => value.is_string(),
        "array" => value.is_array(),
        "object" => value.is_object(),
        _ => false,
    }
}

/// A date and a time with its zone, as RFC 3339 has them; a white space may stand between the two.
fn is_date_time(text: &str) -> bool {
    let is_space = |char: char| char == '\u{feff}' || char.is_whitespace() && char != '\u{85}';
    let parts: Vec<&str> = text.split(|char| matches!(char, 't' | 'T') || is_space(char)).collect();
    matches!(parts[..], [date, time] if is_date(date) && is_time(time).unwrap_or(false))
}

/// The number that a text of digits is.
fn digits(text: &str) -> Option<i32> {
    (!text.is_empty() && text.bytes().all(|byte| byte.is_ascii_digit())).then(|| text.parse().ok())?
}

fn is_date(text: &str) -> bool {
    let bytes = text.as_bytes();
    if !text.is_ascii() || bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return false;
    }
    let (Some(year), Some(month), Some(day)) = (digits(&text[..4]), digits(&text[5..7]), digits(&text[8..])) else {
        return false;
    };
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        1..=12 => 31,
        _ => 0,
    };
    (1..=days).contains(&day)
}

fn is_time(text: &str) -> Option<bool> {
    if !text.is_ascii() || text.len() < 9 || text.as_bytes()[2] != b':' || text.as_bytes()[5] != b':' {
        return None;
    }
    let (hour, minute, second) = (digits(&text[..2])?, digits(&text[3..5])?, digits(&text[6..8])?);
    let mut zone = &text[8..];
    if let Some(rest) = zone.strip_prefix('.') {
        let end = rest.find(|char: char| !char.is_ascii_digit())?;
        if end == 0 {
            return None;
        }
        zone = &rest[end..];
    }
    let (mut hours, mut minutes) = (0, 0);
    if !zone.eq_ignore_ascii_case("z") {
        let sign = if zone.strip_prefix(['+', '-']).is_some() && zone.starts_with('-') { -1 } else { 1 };
        let ahead = zone.strip_prefix(['+', '-'])?;
        hours = digits(ahead.get(..2)?)?;
        let rest = &ahead[2..];
        let rest = rest.strip_prefix(':').filter(|rest| !rest.is_empty()).unwrap_or(rest);
        if !rest.is_empty() {
            minutes = digits(rest).filter(|_| rest.len() == 2)?;
        }
        if hours > 23 || minutes > 59 {
            return Some(false);
        }
        (hours, minutes) = (hours * sign, minutes * sign);
    }
    if hour <= 23 && minute <= 59 && second < 60 {
        return Some(true);
    }
    // a leap second, which comes at the end of a day in UTC
    let minute = minute - minutes;
    let hour = hour - hours - i32::from(minute < 0);
    Some(matches!(hour, 23 | -1) && matches!(minute, 59 | -1) && second < 61)
}
