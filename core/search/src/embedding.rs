//! Same single-question CPU path as common::model. ort permits one environment
//! per process, even after a failed model load. Keep it through database switches.
use anyhow::{Result, anyhow, ensure};
use ort::{
    environment::Environment,
    session::{Session, builder::GraphOptimizationLevel},
    value::Tensor,
};
use std::{path::Path, sync::LazyLock};
use tokenizers::{Tokenizer, TruncationParams};

static ENV: LazyLock<ort::Result<Environment>> = LazyLock::new(|| ort::init().with_name("knowthings").build());

pub struct QuestionModel {
    tokenizer: Tokenizer,
    session: Session,
}

impl QuestionModel {
    pub fn load(model: &Path, tokens: &Path) -> Result<Self> {
        let mut tokenizer = Tokenizer::from_file(tokens).map_err(|e| anyhow!("{e}"))?;
        tokenizer
            .with_truncation(Some(TruncationParams {
                max_length: 512,
                ..Default::default()
            }))
            .map_err(|e| anyhow!("{e}"))?;
        let session = Session::builder(ENV.as_ref().map_err(|e| anyhow!("{e}"))?)?
            .with_optimization_level(GraphOptimizationLevel::Level3)
            .map_err(|e| anyhow!("{e}"))?
            .with_intra_threads(4)
            .map_err(|e| anyhow!("{e}"))?
            .commit_from_file(model)?;
        Ok(Self { tokenizer, session })
    }

    pub fn embed(&mut self, question: &str) -> Result<Vec<f32>> {
        let enc = self.tokenizer.encode(question, true).map_err(|e| anyhow!("{e}"))?;
        let shape = [1i64, enc.len() as i64];
        let ids: Vec<i64> = enc.get_ids().iter().map(|&id| i64::from(id)).collect();
        let outputs = self.session.run(ort::inputs![
            "input_ids" => Tensor::from_array((shape, ids))?,
            "attention_mask" => Tensor::from_array((shape, vec![1i64;enc.len()]))?
        ])?;
        let (_, v) = outputs["sentence_embedding"].try_extract_tensor::<f32>()?;
        ensure!(v.len() == common::model::DIMS, "wrong embedding dimensions");
        let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-12);
        Ok(v.iter().map(|x| x / norm).collect())
    }
}
