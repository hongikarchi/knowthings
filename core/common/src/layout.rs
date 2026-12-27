//! The database layout of `contracts/database.sql`, read from there and never copied.

use sha2::{Digest, Sha256};

pub const DATABASE_SQL: &str = include_str!("../../../contracts/database.sql");
pub const LAYOUT_VERSION: &str = "2";
/// The file in the publication folder that names the newest database of this layout.
pub const POINTER: &str = "current-2.json";

/// A stable id between 1 and 2^53 - 1 from a text (a file's path, a project's folder).
pub fn stable_id(text: &str) -> i64 {
    let h = Sha256::digest(text.as_bytes());
    let v = u64::from_be_bytes(h[..8].try_into().unwrap()) & ((1u64 << 53) - 1);
    v.max(1) as i64
}

/// Normalizes a name for `project_alias.alias`: lower case, no spaces or punctuation.
pub fn normalize_alias(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stable_id_is_in_range_and_stable() {
        let a = stable_id("archive/project/file.pdf");
        assert!((1..(1i64 << 53)).contains(&a));
        assert_eq!(a, stable_id("archive/project/file.pdf"));
        assert_ne!(a, stable_id("archive/project/file2.pdf"));
    }

    #[test]
    fn alias_drops_spaces_and_punctuation() {
        assert_eq!(normalize_alias("Sample Hall (B-동)"), "samplehallb동");
    }

    #[test]
    fn the_pointer_is_named_after_the_layout() {
        assert_eq!(POINTER, format!("current-{LAYOUT_VERSION}.json"));
        assert!(include_str!("../../../contracts/current.schema.json").contains(&format!("\"title\": \"{POINTER}\"")));
        assert!(DATABASE_SQL.contains(&format!("'layout_version',          -- '{LAYOUT_VERSION}'")));
    }

    #[test]
    fn layout_creates_on_an_empty_database() {
        let c = rusqlite::Connection::open_in_memory().unwrap();
        c.execute_batch(DATABASE_SQL).unwrap();
        let n: i64 = c.query_row("SELECT count(*) FROM sqlite_master WHERE name = 'passage_index'", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);
    }
}
