//! Passages cut on line ends (ADR-004, ADR-007 "Passages cut on line ends").
//!
//! A passage closes at the first line end once it holds at least 400 characters; a line over 800
//! characters is cut at a space near 400; a short tail joins the passage before it. The cut gives
//! the spans that are embedded; the stored passages cover the whole text with nothing between
//! (`contracts/database.sql`), each running to the start of the next. Only blanks can make one longer
//! than `MOST`; those over it become passages of their own.

const TARGET: usize = 400;
const LONG: usize = 800;
/// Bytes of a stored passage. The parts count them in 16 bits (`contracts/parts.md`).
const MOST: usize = u16::MAX as usize;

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
    let mut out = Vec::with_capacity(spans.len());
    let blanks = |out: &mut Vec<Passage>, mut start: usize, stop: usize| {
        while start < stop {
            let end = text.floor_char_boundary(stop.min(start + MOST));
            let char_at = |byte| byte_of.partition_point(|&b| b < byte);
            out.push(Passage { start, end, embed: (start, end), chars: (char_at(start), char_at(end)) });
            start = end;
        }
    };
    if spans.is_empty() {
        blanks(&mut out, 0, text.len());
    }
    for (k, &(a, b)) in spans.iter().enumerate() {
        let mut start = if k == 0 { 0 } else { byte_of[a] };
        if byte_of[b] - start > MOST {
            blanks(&mut out, start, byte_of[a]);
            start = byte_of[a];
        }
        let next = spans.get(k + 1).map(|&(na, _)| byte_of[na]).unwrap_or(text.len());
        let end = text.floor_char_boundary(next.min(start + MOST));
        out.push(Passage { start, end, embed: (byte_of[a], byte_of[b]), chars: (a, b) });
        blanks(&mut out, end, next);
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
    fn a_long_run_of_blanks_is_split_into_several_passages() {
        let (one, two) = ("가나 다\n".repeat(100), "라마 바\n".repeat(100));
        for blank in ["\n", " ", "\t", "\r\n", "\u{3000}", " \u{2003}\n"] {
            for bytes in [100, MOST - 1500, MOST, MOST + 1, 3 * MOST] {
                let gap = blank.repeat(bytes / blank.len());
                for t in [format!("{one}{gap}{two}"), format!("{gap}{one}"), format!("{one}{gap}"), gap.clone()] {
                    let p = passages(&t);
                    assert!(p.iter().all(|p| p.start < p.end && p.end - p.start <= MOST));
                    assert_eq!(p.iter().map(|p| &t[p.start..p.end]).collect::<String>(), t);
                    // Every word stays whole, in the passage that is embedded with it.
                    let words = |s: &str| s.split_whitespace().map(str::to_owned).collect::<Vec<_>>();
                    assert_eq!(p.iter().flat_map(|p| words(&t[p.start..p.end])).collect::<Vec<_>>(), words(&t));
                    for p in &p {
                        assert_eq!(t[p.start..p.end].trim(), t[p.embed.0..p.embed.1].trim());
                        assert!(p.start <= p.embed.0 && p.embed.1 <= p.end);
                        assert_eq!(t.chars().skip(p.chars.0).take(p.chars.1 - p.chars.0).collect::<String>(), t[p.embed.0..p.embed.1]);
                    }
                    if t.len() <= MOST {
                        assert_eq!(p.len(), cut(&t).len().max(1));
                    }
                }
            }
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
