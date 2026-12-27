//! Reading the handover corpus (bundle format 0.5): projects, their file lines, and document texts.

use std::collections::HashMap;
use std::path::Path;
use std::sync::LazyLock;

use anyhow::{Context, Result};
use regex::Regex;

static KV: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(\w+)=("(?:[^"\\]|\\.)*"|\S*)"#).unwrap());

/// The `key=value` fields of an `@DOC` or `@LEDGER` line.
pub fn parse_fields(line: &str) -> HashMap<String, String> {
    let mut d = HashMap::new();
    for c in KV.captures_iter(line) {
        let mut v = c[2].to_string();
        if v.starts_with('"') && v.len() >= 2 {
            v = v[1..v.len() - 1].replace("\\\"", "\"");
        }
        d.insert(c[1].to_string(), v);
    }
    d
}

pub struct ProjectSource {
    pub slug: String,
    pub candidate: String,
    pub code_month: Option<String>,
    /// `@DOC` lines of documents with text, in body order, with `off` and `len`.
    pub body_docs: Vec<HashMap<String, String>>,
    /// `@DOC` lines of files without text.
    pub ledger_docs: Vec<HashMap<String, String>>,
}

pub fn read_project(bundle_dir: &Path, slug: &str) -> Result<ProjectSource> {
    let dir = bundle_dir.join(slug);
    let bundle = std::fs::read_to_string(dir.join("bundle.md")).with_context(|| format!("{slug}/bundle.md"))?;
    let mut led = HashMap::new();
    let mut body_docs = Vec::new();
    for line in bundle.lines() {
        if line.starts_with("@LEDGER candidate=") {
            led = parse_fields(&line[8..]);
        } else if line.starts_with("n=") && line.contains(" @DOC ") {
            body_docs.push(parse_fields(line));
        }
    }
    let mut ledger_docs = Vec::new();
    if let Ok(ledger) = std::fs::read_to_string(dir.join("ledger.md")) {
        for line in ledger.lines() {
            if line.starts_with("@DOC ") {
                ledger_docs.push(parse_fields(line));
            }
        }
    }
    Ok(ProjectSource {
        slug: slug.to_string(),
        candidate: led.get("candidate").cloned().unwrap_or_else(|| slug.to_string()),
        code_month: led.get("code_month").filter(|v| v.as_str() != "-").cloned(),
        body_docs,
        ledger_docs,
    })
}

/// A document's text: its block in `body.md` without the header line.
pub fn doc_text(body: &[u8], off: usize, len: usize) -> String {
    let blk = String::from_utf8_lossy(&body[off.min(body.len())..(off + len).min(body.len())]);
    match blk.find('\n') {
        Some(i) => blk[i + 1..].to_string(),
        None => String::new(),
    }
}

/// macOS resource forks (ADR-009) and Office lock files are skipped by path (SPEC).
pub fn is_sidecar(key: &str) -> bool {
    key.split(['\\', '/']).any(|s| {
        s.eq_ignore_ascii_case(".AppleDouble") || s.eq_ignore_ascii_case("__MACOSX") || s.starts_with("._") || s.starts_with("~$")
    })
}

/// Date and precision from the corpus' `date` field (`YYYY-MM-DD`, `YYYY-MM`, `YYYY`, `-`).
pub fn date_of(v: Option<&String>) -> (Option<String>, Option<&'static str>) {
    let Some(v) = v else { return (None, None) };
    let b = v.as_bytes();
    let digits = |r: std::ops::Range<usize>| b.get(r).is_some_and(|s| s.iter().all(u8::is_ascii_digit));
    match v.len() {
        10 if digits(0..4) && digits(5..7) && digits(8..10) => (Some(v.clone()), Some("day")),
        7 if digits(0..4) && digits(5..7) => (Some(format!("{v}-01")), Some("month")),
        4 if digits(0..4) => (Some(format!("{v}-01-01")), Some("year")),
        _ => (None, None),
    }
}

/// Why a file of the corpus was not read, in the contract's words.
pub fn reason_of(status: &str, ext: &str) -> &'static str {
    match status {
        "skipped_size" => "too_large",
        "error" | "no_original" => "error",
        "deferred_dup" => "duplicate",
        "net0" | "nocache" | "empty" | "ok" => "empty",
        _ => match ext {
            "jpg" | "jpeg" | "png" | "gif" | "bmp" | "tif" | "tiff" | "heic" | "webp" => "photograph",
            "3dm" | "skp" | "max" | "rvt" | "blend" | "obj" | "fbx" | "3ds" | "ifc" | "stl" | "dae" | "rhl" => "model",
            _ => "no_reader",
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fields_with_quotes() {
        let d = parse_fields(r#"n=0001 off=22 len=90 @DOC id=ab12 name="회의 \"초안\".pdf" date=2021-01-11 head=-"#);
        assert_eq!(d["off"], "22");
        assert_eq!(d["name"], "회의 \"초안\".pdf");
        assert_eq!(d["head"], "-");
    }

    #[test]
    fn dates_fill_the_unknown_part() {
        assert_eq!(date_of(Some(&"2021-03".into())), (Some("2021-03-01".into()), Some("month")));
        assert_eq!(date_of(Some(&"-".into())), (None, None));
    }

    #[test]
    fn sidecars_by_path() {
        assert!(is_sidecar(r"share\proj\.AppleDouble\a.pdf"));
        assert!(is_sidecar("share/proj/._a.pdf"));
        assert!(is_sidecar("share/proj/~$a.docx"));
        assert!(!is_sidecar("share/proj/a.pdf"));
        assert!(!is_sidecar("share/proj/a~$.pdf"));
    }

    #[test]
    fn doc_text_drops_the_header_line() {
        assert_eq!(doc_text("### @DOC id=1\n본문\n".as_bytes(), 0, 21), "본문\n");
    }
}
