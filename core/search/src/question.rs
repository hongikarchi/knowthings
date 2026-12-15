//! Step 1 helpers: years named in a question, and the study's name normalization for step 2.

/// Years a question names: four digits (19xx, 20xx), two digits before 년, and 올해, 금년, 작년,
/// 재작년 counted from `this_year`.
pub fn years(q: &str, this_year: i32) -> Vec<i32> {
    let c: Vec<char> = q.chars().collect();
    let digit = |i: usize| c.get(i).is_some_and(|x| x.is_ascii_digit());
    let mut ys = Vec::new();
    for i in 0..c.len() {
        let before = i > 0 && digit(i - 1);
        if !before && (0..4).all(|k| digit(i + k)) && !digit(i + 4) {
            let s: String = c[i..i + 4].iter().collect();
            if s.starts_with("19") || s.starts_with("20") {
                ys.push(s.parse().unwrap());
            }
        }
        if !before && digit(i) && digit(i + 1) && c.get(i + 2) == Some(&'년') {
            let v: i32 = c[i..i + 2].iter().collect::<String>().parse().unwrap();
            if v <= 30 {
                ys.push(2000 + v);
            } else if v >= 90 {
                ys.push(1900 + v);
            }
        }
    }
    if q.contains("재작년") {
        ys.push(this_year - 2);
    }
    if q.replace("재작년", "").contains("작년") {
        ys.push(this_year - 1);
    }
    if q.contains("올해") || q.contains("금년") {
        ys.push(this_year);
    }
    ys.sort();
    ys.dedup();
    ys
}

/// Lower case without spaces and the punctuation the study removed when matching whole names.
pub fn nospace(s: &str) -> String {
    s.to_lowercase().chars().filter(|c| !c.is_whitespace() && !"-_.()[],·".contains(*c)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn years_in_questions() {
        assert_eq!(years("2023년 설계 회의", 2026), vec![2023]);
        assert_eq!(years("23년 견적과 작년 일정", 2026), vec![2023, 2025]);
        assert_eq!(years("재작년 도면", 2026), vec![2024]);
        assert_eq!(years("12345 번", 2026), Vec::<i32>::new());
    }

    #[test]
    fn nospace_keeps_letters() {
        assert_eq!(nospace("Sample-Hall (B동)"), "samplehallb동");
    }
}
