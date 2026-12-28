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
    /// How passages are ordered inside a document: "fused" (rank fusion of word score and cosine),
    /// "meaning" (cosine first, word score on ties) or "words" (word score first, cosine on ties).
    #[serde(default = "fused")]
    pub passage_order: String,
    /// The first this many documents of the fused order get `first_documents_passages` passages.
    #[serde(default)]
    pub first_documents: usize,
    #[serde(default = "one")]
    pub first_documents_passages: usize,
    /// Passages before and after each chosen passage that are handed over with it.
    #[serde(default)]
    pub neighbours: usize,
    /// The AI's one request for more: at most this many documents, this many next passages each.
    #[serde(default)]
    pub more_documents: usize,
    #[serde(default)]
    pub more_passages_per_document: usize,
    /// Weight of the other words of the retry in the word list.
    #[serde(default = "retry_weight")]
    pub retry_word_weight: f64,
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
    /// Passages that the working database scores again with the fine vectors, and the parts with both
    /// bits (ADR-020).
    pub bits_candidates: usize,
    pub high_candidates: usize,
    pub meaning_passages: usize,
    /// Groups of vectors that a question reads from the file server until the vectors have arrived.
    pub groups_read: usize,
    pub passage_order_constant: f64,
    pub max_sources: usize,
    pub answer_timeout_seconds: f64,
    /// How long a question waits for the meaning model before it is answered by words alone.
    pub model_wait_seconds: f64,
    /// How long the AI program is kept running without a question.
    pub ai_idle_minutes: f64,
}

fn fused() -> String {
    "fused".into()
}

fn retry_weight() -> f64 {
    0.6
}

fn one() -> usize {
    1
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
