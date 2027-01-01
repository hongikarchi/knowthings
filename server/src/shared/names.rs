//! Names in a Windows address. An address the settings accept must also open originals.

use std::sync::LazyLock;

use regex::Regex;

pub fn valid_part(part: &str) -> bool {
    let forbidden = |char: char| char < ' ' || r#"\/:*?"<>|"#.contains(char);
    !part.is_empty() && !part.contains(forbidden) && !part.ends_with(['.', ' '])
}

pub fn valid_server(name: &str) -> bool {
    static NAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[\p{L}\p{N}_.-]+$").expect("a pattern"));
    valid_part(name) && NAME.is_match(name)
}

/// White space as every check of a text here has taken it.
pub fn is_space(char: char) -> bool {
    char == '\u{feff}' || char.is_whitespace() && char != '\u{85}'
}
