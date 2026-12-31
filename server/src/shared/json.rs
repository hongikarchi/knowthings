//! JSON as the files of the log, the settings and the messages have had it from the start: every number is a double, a
//! whole one is written without a point, and very small and large ones as `1e-7` and `1e+21`.

use serde_json::{Map, Number, Value};

/// The largest whole number that is one number and no other.
const LARGEST_WHOLE: f64 = 9_007_199_254_740_991.0;
/// A deeper text is no JSON here, since each level takes some of the stack.
const DEEPEST: usize = 500;

/// Reads what is stored. Half of a character pair becomes U+FFFD, so that it does not hide the rest of its line.
pub fn parse(text: &str) -> Option<Value> {
    read(text, false)
}

/// Reads what is asked. Half of a character pair cannot be passed on, so it is refused.
pub fn parse_request(text: &str) -> Option<Value> {
    read(text.strip_prefix('\u{feff}').unwrap_or(text), true)
}

fn read(text: &str, strict: bool) -> Option<Value> {
    let mut reader = Reader { text, at: 0, strict };
    reader.space();
    let value = reader.value(0)?;
    reader.space();
    (reader.at == text.len()).then_some(value)
}

struct Reader<'a> {
    text: &'a str,
    at: usize,
    strict: bool,
}

impl Reader<'_> {
    fn next(&self) -> Option<u8> {
        self.text.as_bytes().get(self.at).copied()
    }

    fn space(&mut self) {
        while matches!(self.next(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.at += 1;
        }
    }

    /// Steps over the byte when it comes next.
    fn take(&mut self, byte: u8) -> bool {
        let there = self.next() == Some(byte);
        self.at += usize::from(there);
        there
    }

    fn word(&mut self, word: &str, value: Value) -> Option<Value> {
        word.bytes().all(|byte| self.take(byte)).then_some(value)
    }

    fn value(&mut self, depth: usize) -> Option<Value> {
        if depth > DEEPEST {
            return None;
        }
        match self.next()? {
            b'{' => self.object(depth),
            b'[' => self.list(depth),
            b'"' => self.string().map(Value::String),
            b't' => self.word("true", Value::Bool(true)),
            b'f' => self.word("false", Value::Bool(false)),
            b'n' => self.word("null", Value::Null),
            _ => self.number(),
        }
    }

    fn object(&mut self, depth: usize) -> Option<Value> {
        let mut map = Map::new();
        self.at += 1;
        self.space();
        if self.take(b'}') {
            return Some(Value::Object(map));
        }
        loop {
            if self.next() != Some(b'"') {
                return None;
            }
            let key = self.string()?;
            self.space();
            if !self.take(b':') {
                return None;
            }
            self.space();
            map.insert(key, self.value(depth + 1)?);
            self.space();
            if !self.take(b',') {
                return self.take(b'}').then_some(Value::Object(map));
            }
            self.space();
        }
    }

    fn list(&mut self, depth: usize) -> Option<Value> {
        let mut list = Vec::new();
        self.at += 1;
        self.space();
        if self.take(b']') {
            return Some(Value::Array(list));
        }
        loop {
            list.push(self.value(depth + 1)?);
            self.space();
            if !self.take(b',') {
                return self.take(b']').then_some(Value::Array(list));
            }
            self.space();
        }
    }

    fn digits(&mut self) -> Option<()> {
        let start = self.at;
        while matches!(self.next(), Some(b'0'..=b'9')) {
            self.at += 1;
        }
        (self.at > start).then_some(())
    }

    fn number(&mut self) -> Option<Value> {
        let start = self.at;
        self.take(b'-');
        if !self.take(b'0') {
            self.digits()?;
        }
        if self.take(b'.') {
            self.digits()?;
        }
        if self.take(b'e') || self.take(b'E') {
            let _ = self.take(b'+') || self.take(b'-');
            self.digits()?;
        }
        self.text[start..self.at].parse().ok().map(number)
    }

    fn string(&mut self) -> Option<String> {
        let mut read = String::new();
        self.at += 1;
        loop {
            let start = self.at;
            while matches!(self.next(), Some(byte) if byte >= b' ' && byte != b'"' && byte != b'\\') {
                self.at += 1;
            }
            read.push_str(&self.text[start..self.at]);
            if self.take(b'"') {
                return Some(read);
            }
            if !self.take(b'\\') {
                return None;
            }
            let escape = self.next()?;
            self.at += 1;
            read.push(match escape {
                b'"' | b'\\' | b'/' => escape as char,
                b'b' => '\u{8}',
                b'f' => '\u{c}',
                b'n' => '\n',
                b'r' => '\r',
                b't' => '\t',
                b'u' => self.unit()?,
                _ => return None,
            });
        }
    }

    /// The character of `\uXXXX`, or of two of them.
    fn unit(&mut self) -> Option<char> {
        let first = self.hex()?;
        if (0xd800..0xdc00).contains(&first) && self.text.as_bytes()[self.at..].starts_with(b"\\u") {
            let after = self.at;
            self.at += 2;
            let second = self.hex()?;
            if (0xdc00..0xe000).contains(&second) {
                return char::from_u32(0x10000 + ((first - 0xd800) << 10) + (second - 0xdc00));
            }
            self.at = after;
        }
        char::from_u32(first).or((!self.strict).then_some(char::REPLACEMENT_CHARACTER))
    }

    fn hex(&mut self) -> Option<u32> {
        let mut read = 0;
        for _ in 0..4 {
            read = read * 16 + (self.next()? as char).to_digit(16)?;
            self.at += 1;
        }
        Some(read)
    }
}

/// A number as it is kept: a whole one as such, so that it is known for one.
pub fn number(read: f64) -> Value {
    if read.fract() == 0.0 && read.abs() <= LARGEST_WHOLE {
        return Value::from(read as i64);
    }
    Number::from_f64(read).map_or(Value::Null, Value::Number)
}

pub fn text(value: &Value) -> String {
    let mut written = String::new();
    write(value, &mut written);
    written
}

fn write(value: &Value, to: &mut String) {
    match value {
        Value::Array(list) => {
            to.push('[');
            for (i, one) in list.iter().enumerate() {
                if i > 0 {
                    to.push(',');
                }
                write(one, to);
            }
            to.push(']');
        }
        Value::Object(map) => {
            to.push('{');
            for (i, (key, one)) in map.iter().enumerate() {
                if i > 0 {
                    to.push(',');
                }
                *to += &Value::from(key.as_str()).to_string();
                to.push(':');
                write(one, to);
            }
            to.push('}');
        }
        Value::Number(number) if number.is_f64() => *to += &decimal(number.as_f64().unwrap_or_default()),
        other => *to += &other.to_string(),
    }
}

fn decimal(number: f64) -> String {
    if number == 0.0 {
        return "0".into();
    }
    // the shortest digits that read as the same number, and where the point stands among them
    let shortest = format!("{:e}", number.abs());
    let (digits, power) = shortest.split_once('e').expect("an exponent");
    let digits = digits.replace('.', "");
    let point = power.parse::<i32>().expect("a whole exponent") + 1;
    let many = digits.len() as i32;
    let written = if (many..=21).contains(&point) {
        digits + &"0".repeat((point - many) as usize)
    } else if (1..=21).contains(&point) {
        let (whole, rest) = digits.split_at(point as usize);
        format!("{whole}.{rest}")
    } else if (-5..=0).contains(&point) {
        format!("0.{}{digits}", "0".repeat(-point as usize))
    } else {
        let (first, rest) = digits.split_at(1);
        let dot = if rest.is_empty() { "" } else { "." };
        let sign = if point > 0 { "+" } else { "-" };
        format!("{first}{dot}{rest}e{sign}{}", (point - 1).abs())
    };
    if number < 0.0 { format!("-{written}") } else { written }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_text_is_written_back_in_the_form_it_has_always_had() {
        for (read, written) in [
            (" {} ", "{}"),
            (
                "[1.0, -0, 1e2, 1E-7, 0.1, 1e21, 123456789012345680000]",
                "[1,0,100,1e-7,0.1,1e+21,123456789012345680000]",
            ),
            ("[-12.25, 0.000001, 1.5e-7, 5e-324, 1e999]", "[-12.25,0.000001,1.5e-7,5e-324,null]"),
            (r#"{"b":1,"a":5,"b":6}"#, r#"{"b":6,"a":5}"#),
            (r#""\u00e9\ud83d\ude00\/\b\u001f\u007f""#, "\"é😀/\\b\\u001f\u{7f}\""),
            ("\"\u{2028}\"\r", "\"\u{2028}\""),
        ] {
            assert_eq!(text(&parse(read).unwrap()), written);
            assert_eq!(text(&parse_request(read).unwrap()), written);
        }
    }

    #[test]
    fn half_a_pair_is_shown_when_stored_and_refused_when_asked() {
        for half in [r#""\ud83dx""#, r#""\ude00x""#] {
            assert_eq!(parse(half).unwrap(), "\u{fffd}x");
            assert!(parse_request(half).is_none());
        }
        assert_eq!(parse(r#""\ud83d\ud83d\ude00""#).unwrap(), "\u{fffd}😀");
    }

    #[test]
    fn what_is_no_json_is_not_read() {
        for text in [
            "",
            "{",
            "[1,]",
            "{\"a\" 1}",
            "{} x",
            "tru",
            "trux",
            "01",
            "1.",
            "-",
            "+1",
            "\"a\nb\"",
            "\"\\x\"",
            "\"\\u12g4\"",
            "\u{a0}1",
            "\u{feff}{}",
        ] {
            assert!(parse(text).is_none(), "{text:?}");
        }
        assert!(parse_request("\u{feff}{}").is_some());
        assert!(parse(&"[".repeat(1_000_000)).is_none());
    }
}
