//! Shares with bootstrap intervals, paired McNemar tests and times, from the judge's JSON lines.

use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use anyhow::Result;

use crate::judge::Row;

/// Share and its 95% bootstrap interval (4,000 resamples, fixed seed), as in ADR-007.
pub fn share_ci(x: &[bool]) -> (f64, f64, f64) {
    let n = x.len();
    if n == 0 {
        return (f64::NAN, f64::NAN, f64::NAN);
    }
    let mean = x.iter().filter(|b| **b).count() as f64 / n as f64;
    let mut seed: u64 = 0x2026_1216;
    let mut next = || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed
    };
    let mut bs: Vec<f64> = (0..4000)
        .map(|_| (0..n).filter(|_| x[(next() % n as u64) as usize]).count() as f64 / n as f64)
        .collect();
    bs.sort_by(f64::total_cmp);
    (mean, bs[100], bs[3899])
}

/// Exact two-sided McNemar test: (only first right, only second right, p).
pub fn mcnemar(a: &[bool], b: &[bool]) -> (usize, usize, f64) {
    let only_a = a.iter().zip(b).filter(|(x, y)| **x && !**y).count();
    let only_b = a.iter().zip(b).filter(|(x, y)| !**x && **y).count();
    let n = only_a + only_b;
    if n == 0 {
        return (0, 0, 1.0);
    }
    let k = only_a.min(only_b);
    // sum of C(n, i) / 2^n for i <= k, in logs
    let lf = |m: usize| (1..=m).map(|i| (i as f64).ln()).sum::<f64>();
    let p: f64 = (0..=k).map(|i| (lf(n) - lf(i) - lf(n - i) - n as f64 * 2f64.ln()).exp()).sum();
    (only_a, only_b, (2.0 * p).min(1.0))
}

fn pct(v: &mut [f64], q: f64) -> f64 {
    if v.is_empty() {
        return f64::NAN;
    }
    v.sort_by(f64::total_cmp);
    let i = ((v.len() - 1) as f64 * q).round() as usize;
    v[i]
}

fn fmt_share(x: &[bool]) -> String {
    let (m, lo, hi) = share_ci(x);
    format!("{:.1}% [{:.1}–{:.1}] (n {})", m * 100.0, lo * 100.0, hi * 100.0, x.len())
}

pub fn print(files: &[String]) -> Result<()> {
    let mut by: BTreeMap<(String, usize), HashMap<String, Row>> = BTreeMap::new();
    for f in files {
        let name = Path::new(f).file_stem().unwrap().to_string_lossy().into_owned();
        for line in std::fs::read_to_string(f)?.lines() {
            let r: Row = serde_json::from_str(line)?;
            by.entry((name.clone(), r.budget)).or_default().insert(r.qid.clone(), r);
        }
    }
    for ((name, budget), rows) in &by {
        let mut qids: Vec<&String> = rows.keys().collect();
        qids.sort();
        let ans: Vec<&Row> = qids.iter().map(|q| &rows[*q]).filter(|r| r.answerable).collect();
        let un: Vec<&Row> = qids.iter().map(|q| &rows[*q]).filter(|r| !r.answerable).collect();
        let mut sms: Vec<f64> = rows.values().map(|r| r.search_ms).collect();
        let mut chars: Vec<f64> = rows.values().map(|r| r.chars as f64).collect();
        let mut docs: Vec<f64> = rows.values().map(|r| r.docs_read as f64).collect();
        println!("## {name}, budget {budget}");
        println!("- answering document inside what the AI reads: {}", fmt_share(&ans.iter().map(|r| r.in_read).collect::<Vec<_>>()));
        println!("- search ms median {:.0}, p95 {:.0}, max {:.0}; characters read median {:.0}; documents read median {:.0}", pct(&mut sms, 0.5), pct(&mut sms, 0.95), pct(&mut sms, 1.0), pct(&mut chars, 0.5), pct(&mut docs, 0.5));
        let with_ai: Vec<&Row> = rows.values().filter(|r| r.answered.is_some()).collect();
        if with_ai.is_empty() {
            continue;
        }
        let a_ai: Vec<&Row> = ans.iter().copied().filter(|r| r.answered.is_some()).collect();
        println!("- answering document among the cited sources: {}", fmt_share(&a_ai.iter().map(|r| r.cited_gold == Some(true)).collect::<Vec<_>>()));
        let within = with_ai.iter().filter(|r| r.answered == Some(true) && r.answer_s.is_some_and(|s| s <= 30.0)).count();
        let to = with_ai.iter().filter(|r| r.timed_out == Some(true)).count();
        let failed = with_ai.iter().filter(|r| r.answered == Some(false) && r.timed_out != Some(true)).count();
        let mut asec: Vec<f64> = with_ai.iter().filter_map(|r| r.answer_s).collect();
        let mut first: Vec<f64> = with_ai.iter().filter_map(|r| r.first_output_s).collect();
        println!(
            "- answers within 30 s: {within} of {} ({:.1}%); 30-second fallback {to}; failed {failed}; answer s median {:.1}, p95 {:.1}, slowest {:.1}; first output median {:.1}",
            with_ai.len(),
            100.0 * within as f64 / with_ai.len() as f64,
            pct(&mut asec, 0.5),
            pct(&mut asec, 0.95),
            pct(&mut asec, 1.0),
            pct(&mut first, 0.5)
        );
        let sum = |f: fn(&Row) -> Option<usize>| with_ai.iter().filter_map(|r| f(r)).sum::<usize>();
        println!(
            "- quotes {}: exact {}, same up to spacing {}, corrected {}, removed {}; extra calls {}",
            sum(|r| r.quotes),
            sum(|r| r.quotes_exact),
            sum(|r| r.quotes_spacing),
            sum(|r| r.quotes_corrected),
            sum(|r| r.quotes_removed),
            sum(|r| r.calls) - with_ai.len()
        );
        let un_ai: Vec<&&Row> = un.iter().filter(|r| r.answered == Some(true)).collect();
        println!("- unanswerable: said the sources do not hold the answer {} of {}", un_ai.iter().filter(|r| r.found == Some(false)).count(), un_ai.len());
        println!("- answerable: said found {} of {}", a_ai.iter().filter(|r| r.found == Some(true)).count(), a_ai.len());
    }
    // pairwise McNemar within each file, on the questions both budgets have
    let names: Vec<String> = by.keys().map(|k| k.0.clone()).collect::<std::collections::BTreeSet<_>>().into_iter().collect();
    for name in names {
        let budgets: Vec<usize> = by.keys().filter(|k| k.0 == name).map(|k| k.1).collect();
        for (i, &x) in budgets.iter().enumerate() {
            for &y in &budgets[i + 1..] {
                let (a, b) = (&by[&(name.clone(), x)], &by[&(name.clone(), y)]);
                let mut qs: Vec<&String> = a.keys().filter(|q| b.contains_key(*q) && a[*q].answerable).collect();
                qs.sort();
                let m = |f: fn(&Row) -> bool| {
                    let va: Vec<bool> = qs.iter().map(|q| f(&a[*q])).collect();
                    let vb: Vec<bool> = qs.iter().map(|q| f(&b[*q])).collect();
                    mcnemar(&va, &vb)
                };
                let (p1, p2, p) = m(|r| r.in_read);
                println!("McNemar {name} {x} vs {y}, inside what the AI reads: only {x} {p1}, only {y} {p2}, p = {p:.3} (n {})", qs.len());
                if qs.iter().all(|q| a[*q].answered.is_some() && b[*q].answered.is_some()) && !qs.is_empty() {
                    let (p1, p2, p) = m(|r| r.cited_gold == Some(true));
                    println!("McNemar {name} {x} vs {y}, cited: only {x} {p1}, only {y} {p2}, p = {p:.3}");
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mcnemar_exact() {
        // 1 against 9 discordant: p = 2 * (1 + 10) / 1024
        let a = [true, false, false, false, false, false, false, false, false, false];
        let b = [false, true, true, true, true, true, true, true, true, true];
        let (x, y, p) = mcnemar(&a, &b);
        assert_eq!((x, y), (1, 9));
        assert!((p - 22.0 / 1024.0).abs() < 1e-9);
    }

    #[test]
    fn share_interval_contains_the_share() {
        let x: Vec<bool> = (0..100).map(|i| i % 4 != 0).collect();
        let (m, lo, hi) = share_ci(&x);
        assert!((m - 0.75).abs() < 1e-9 && lo < m && m < hi);
    }
}
