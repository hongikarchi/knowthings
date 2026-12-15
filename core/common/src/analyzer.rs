//! Word parts and surface bigrams (ADR-005 step 1, ADR-008): the same rule for the builder and the reader.

use std::path::Path;

use anyhow::Result;

use crate::kiwi::{Kiwi, MATCH_OPTIONS};

/// Tags whose morphemes are indexed: nouns, roots, foreign words, numbers, verb and adjective stems.
const KEEP: [&str; 8] = ["NNG", "NNP", "XR", "SL", "SH", "SN", "VV", "VA"];
/// A line longer than this many characters is analysed in pieces (the study's rule).
const MAX_PIECE_CHARS: usize = 1500;

/// One indexed term: the word part, where it starts (byte offset in the analysed text), and the
/// surface bigram it forms with the content word part before it when the two touch.
#[derive(Debug, Clone, PartialEq)]
pub struct Term {
    pub form: String,
    pub byte: usize,
    pub gram: Option<String>,
}

pub struct Analyzer {
    kiwi: Kiwi,
}

impl Analyzer {
    pub fn load(kiwi_dir: &Path) -> Result<Analyzer> {
        Ok(Analyzer { kiwi: Kiwi::load(kiwi_dir)? })
    }

    pub fn version(&self) -> &str {
        self.kiwi.version()
    }

    /// The fixed settings, as recorded in `meta.analyzer_settings`.
    pub fn settings_json(&self) -> String {
        format!(
            r#"{{"match_options":"0x{MATCH_OPTIONS:X}","model":"cong","dialects":"standard","typo_correction":false,"tags":["NNG","NNP","XR","SL","SH","SN","VV","VA"],"lower_case":true,"bigrams":"surface, touching content word parts","max_piece_chars":{MAX_PIECE_CHARS}}}"#
        )
    }

    /// Terms of one piece of text analysed as a whole (a question, a file name, a first line).
    pub fn terms(&self, text: &str) -> Result<Vec<Term>> {
        let mut out = Vec::new();
        self.terms_into(text, 0, &mut out)?;
        Ok(out)
    }

    /// Terms of a document's text: non-empty lines analysed one by one, long lines in pieces,
    /// with byte offsets in the whole text.
    pub fn text_terms(&self, text: &str) -> Result<Vec<Term>> {
        let mut out = Vec::new();
        for (offset, piece) in split_lines(text) {
            self.terms_into(piece, offset, &mut out)?;
        }
        Ok(out)
    }

    fn terms_into(&self, text: &str, base: usize, out: &mut Vec<Term>) -> Result<()> {
        if text.is_empty() {
            return Ok(());
        }
        let mut units: Vec<u16> = Vec::with_capacity(text.len());
        // byte offset of every UTF-16 unit, and one past the end
        let mut byte_at: Vec<usize> = Vec::with_capacity(text.len() + 1);
        for (b, c) in text.char_indices() {
            let mut buf = [0u16; 2];
            for u in c.encode_utf16(&mut buf) {
                units.push(*u);
                byte_at.push(b);
            }
        }
        byte_at.push(text.len());
        let (mut ps, mut pe): (isize, isize) = (-1, -1);
        for m in self.kiwi.analyze(&units)? {
            if !KEEP.iter().any(|k| m.tag.starts_with(k)) {
                continue;
            }
            let mut form = m.form.to_lowercase();
            if m.tag.starts_with("SN") {
                form.retain(|c| c != ',');
            }
            if form.is_empty() {
                continue;
            }
            let (start, len) = (m.start as isize, m.len as isize);
            let mut gram = None;
            if len > 0 {
                if ps >= 0 && ps <= start && start <= pe {
                    let end = pe.max(start + len).min(units.len() as isize);
                    let g = String::from_utf16_lossy(&units[ps as usize..end as usize]).to_lowercase();
                    if !g.is_empty() && !g.chars().any(char::is_whitespace) {
                        gram = Some(g);
                    }
                }
                ps = start;
                pe = start + len;
            }
            let byte = base + byte_at[(m.start).min(units.len())];
            out.push(Term { form, byte, gram });
        }
        Ok(())
    }
}

/// Non-empty lines of a text with their byte offsets; a line over `MAX_PIECE_CHARS` characters is
/// cut into pieces of that many characters.
pub fn split_lines(text: &str) -> Vec<(usize, &str)> {
    let mut out = Vec::new();
    let mut pos = 0;
    for line in text.split('\n') {
        if !line.trim().is_empty() {
            let n = line.chars().count();
            if n <= MAX_PIECE_CHARS {
                out.push((pos, line));
            } else {
                let cuts: Vec<usize> = line.char_indices().map(|(b, _)| b).step_by(MAX_PIECE_CHARS).collect();
                for (i, &a) in cuts.iter().enumerate() {
                    let b = cuts.get(i + 1).copied().unwrap_or(line.len());
                    out.push((pos + a, &line[a..b]));
                }
            }
        }
        pos += line.len() + 1;
    }
    out
}

/// Space-joined terms for a word index column. Whitespace inside a term is dropped so that the
/// index's tokenizer, which splits on spaces only, sees each term whole.
pub fn join_terms<'a>(terms: impl IntoIterator<Item = &'a str>) -> String {
    let mut s = String::new();
    for t in terms {
        let t: String = t.chars().filter(|c| !c.is_whitespace() && !c.is_control()).collect();
        if t.is_empty() {
            continue;
        }
        if !s.is_empty() {
            s.push(' ');
        }
        s.push_str(&t);
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_lines_skips_blank_lines_and_keeps_offsets() {
        let text = "첫 줄\n\n  \n둘째 줄";
        let got = split_lines(text);
        assert_eq!(got, vec![(0, "첫 줄"), (text.find("둘째").unwrap(), "둘째 줄")]);
    }

    #[test]
    fn split_lines_cuts_long_lines_by_characters() {
        let line = "가".repeat(MAX_PIECE_CHARS + 10);
        let got = split_lines(&line);
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].1.chars().count(), MAX_PIECE_CHARS);
        assert_eq!(got[1].0, MAX_PIECE_CHARS * 3);
    }

    #[test]
    fn join_terms_drops_inner_spaces() {
        assert_eq!(join_terms(["회의", "a b", "", "도면"]), "회의 ab 도면");
    }

    /// Needs Kiwi: set KNOWTHINGS_KIWI_DIR to a folder with `kiwi.dll` and `model/`.
    #[test]
    fn made_up_sentence_gives_expected_word_parts() {
        let Ok(dir) = std::env::var("KNOWTHINGS_KIWI_DIR") else {
            eprintln!("skipped: KNOWTHINGS_KIWI_DIR not set");
            return;
        };
        let a = Analyzer::load(Path::new(&dir)).unwrap();
        let t = a.terms("도서관 설계용역 회의록을 2024년에 보냈다").unwrap();
        let forms: Vec<&str> = t.iter().map(|t| t.form.as_str()).collect();
        assert_eq!(forms, ["도서관", "설계", "용역", "회의록", "2024", "년", "보내"].iter().filter(|f| forms.contains(f)).copied().collect::<Vec<_>>());
        assert!(forms.contains(&"도서관") && forms.contains(&"회의록") && forms.contains(&"보내"));
        let grams: Vec<&str> = t.iter().filter_map(|t| t.gram.as_deref()).collect();
        assert!(grams.contains(&"설계용역"), "{grams:?}");
        // byte offsets point at the word part in the text
        let text = "도서관 설계용역 회의록을 2024년에 보냈다";
        let r = t.iter().find(|t| t.form == "회의록").unwrap();
        assert!(text[r.byte..].starts_with("회의록"));
    }
}
