//! Every tunable number of the search, in one file (`settings.json`), read by the reader.

use serde::{Deserialize, Serialize};

pub const DEFAULT_JSON: &str = include_str!("../settings.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub source: String,
    pub word_list_documents: usize,
    pub meaning_list_documents: usize,
    pub fusion_constant: f64,
    pub reading_budget_chars: usize,
    pub passages_per_document: usize,
    pub weight_file_name: f64,
    pub weight_folder: f64,
    pub weight_first_line: f64,
    pub weight_body: f64,
    pub weight_bigrams: f64,
    pub weight_best_passage: f64,
    pub project_lift_words: f64,
    pub project_lift_meaning: f64,
    pub year_bonus_words: f64,
    pub year_bonus_meaning_share: f64,
    pub project_facts_min_score: f64,
    pub passage_candidates_words: usize,
    pub bits_candidates: usize,
    pub meaning_passages: usize,
    pub passage_order_constant: f64,
    pub max_sources: usize,
    pub answer_timeout_seconds: f64,
}

impl Default for Settings {
    fn default() -> Settings {
        serde_json::from_str(DEFAULT_JSON).expect("settings.json")
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn default_settings_parse() {
        let s = super::Settings::default();
        assert!(s.reading_budget_chars > 0 && s.word_list_documents > 0);
    }
}
