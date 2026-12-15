//! Passages cut on line ends (ADR-004, ADR-007 "Passages cut on line ends").
//!
//! A passage closes at the first line end once it holds at least 400 characters; a line over 800
//! characters is cut at a space near 400; a short tail joins the passage before it. The cut gives
//! the spans that are embedded; the stored passages cover the whole text with nothing between
//! (`contracts/database.sql`), each running to the start of the next.

const TARGET: usize = 400;
const LONG: usize = 800;

/// Spans in characters `[a, b)` of the text that hold something other than white space.
pub fn cut(text: &str) -> Vec<(usize, usize)> {
    let chars: Vec<char> = text.chars().collect();
    let blank = |a: usize, b: usize| chars[a..b].iter().all(|c| c.is_whitespace());
    // rfind of a space in chars[lo..hi], as an index
    let rfind_space = |lo: usize, hi: usize| -> Option<usize> {
        let hi = hi.min(chars.len());
        if lo >= hi {
            return None;
        }
        (lo..hi).rev().find(|&i| chars[i] == ' ')
    };
    let mut spans = Vec::new();
    let (mut s, mut pos) = (0usize, 0usize);
    let n = chars.len();
    let mut i = 0;
    while i <= n {
        // one line: chars[pos..e]
        let e = (pos..n).find(|&k| chars[k] == '\n').unwrap_or(n);
        let len = e - pos;
        if len > LONG {
            if pos > s && !blank(s, pos) {
                spans.push((s, pos));
            }
            let mut a = pos;
            while e - a > LONG {
                let k = match rfind_space(a + 300, a + 500) {
                    Some(k) if k > 0 => k + 1,
                    _ => a + TARGET,
                };
                spans.push((a, k));
                a = k;
            }
            s = a;
        } else if e - s >= TARGET {
            spans.push((s, e));
            s = e + 1;
        }
        pos = e + 1;
        i = pos;
        if e == n {
            break;
        }
    }
    let end = n;
    if end > s && !blank(s, end) {
        match spans.last_mut() {
            Some(last) if end - s < 100 && end - last.0 <= LONG => last.1 = end,
            _ => spans.push((s, end)),
        }
    }
    spans.into_iter().filter(|&(a, b)| a < b && b <= n && !blank(a, b)).collect()
}

/// A stored passage: its byte range in the text, and the byte range that is embedded.
#[derive(Debug, Clone, PartialEq)]
pub struct Passage {
    pub start: usize,
    pub end: usize,
    pub embed: (usize, usize),
    pub chars: (usize, usize),
}

/// The passages of a text: the cut's spans, widened to cover the whole text.
pub fn passages(text: &str) -> Vec<Passage> {
    let spans = cut(text);
    if text.is_empty() {
        return Vec::new();
    }
    let byte_of: Vec<usize> = text.char_indices().map(|(b, _)| b).chain(std::iter::once(text.len())).collect();
    if spans.is_empty() {
        let n = byte_of.len() - 1;
        return vec![Passage { start: 0, end: text.len(), embed: (0, text.len()), chars: (0, n) }];
    }
    let mut out = Vec::with_capacity(spans.len());
    for (k, &(a, b)) in spans.iter().enumerate() {
        let start = if k == 0 { 0 } else { byte_of[a] };
        let end = spans.get(k + 1).map(|&(na, _)| byte_of[na]).unwrap_or(text.len());
        out.push(Passage { start, end, embed: (byte_of[a], byte_of[b]), chars: (a, b) });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_text_is_one_passage_covering_it() {
        let t = "\n짧은 글\n";
        let p = passages(t);
        assert_eq!(p.len(), 1);
        assert_eq!((p[0].start, p[0].end), (0, t.len()));
        assert_eq!(&t[p[0].embed.0..p[0].embed.1], t); // the study embeds the span from the start
    }

    #[test]
    fn closes_at_the_first_line_end_after_400_characters() {
        let line = "가".repeat(250);
        let t = format!("{line}\n{line}\n{line}\n{line}");
        let p = passages(&t);
        assert_eq!(p.len(), 2);
        assert_eq!(p[0].chars, (0, 501));
        // covers the text with nothing between
        assert_eq!(p[0].end, p[1].start);
        assert_eq!(p[1].end, t.len());
    }

    #[test]
    fn long_line_is_cut_at_a_space() {
        let words: Vec<String> = (0..300).map(|i| format!("w{i:03}")).collect();
        let t = words.join(" ");
        let p = passages(&t);
        assert!(p.len() >= 3);
        for w in p.windows(2) {
            assert_eq!(w[0].end, w[1].start);
            assert!(t[..w[1].start].ends_with(' '));
        }
    }

    #[test]
    fn short_tail_joins_the_passage_before() {
        let t = format!("{}\n끝", "나".repeat(450));
        let p = passages(&t);
        assert_eq!(p.len(), 1);
        assert_eq!(p[0].chars, (0, 452));
    }
}
