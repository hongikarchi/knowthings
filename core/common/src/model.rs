//! The meaning model: bge-m3 through ONNX Runtime (`ort`) and its tokenizer (ADR-005 section 7, ADR-008).
//! The builder runs the full-precision file, on a graphics card when it has one; the reader runs the
//! 8-bit file on the CPU. Output `sentence_embedding`, normalized to length 1.

use std::path::Path;
use std::sync::LazyLock;

use anyhow::{Result, anyhow};
use ort::session::Session;
use ort::session::builder::GraphOptimizationLevel;
use ort::value::Tensor;
use tokenizers::{Tokenizer, TruncationParams};

pub const DIMS: usize = 1024;
/// Longest input in tokens; longer passages are cut, as the study's model did.
const MAX_TOKENS: usize = 512;

// ONNX Runtime permits only one environment per process, across all
// database versions and both the keeper's GPU and candidate search sessions.
static ENV: LazyLock<ort::Result<ort::environment::Environment>> =
    LazyLock::new(|| ort::init().with_name("knowthings").build());

pub struct Model {
    session: Session,
    tokenizer: Tokenizer,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Device {
    Cpu,
    /// The graphics card through DirectML (builder only, feature `gpu`).
    Gpu,
}

impl Model {
    pub fn load(model_file: &Path, tokenizer_file: &Path, threads: usize, device: Device) -> Result<Model> {
        let env = ENV.as_ref().map_err(|e| anyhow!("{e}"))?;
        let mut builder = Session::builder(env)?
            .with_optimization_level(GraphOptimizationLevel::Level3)
            .map_err(|e| anyhow!("{e}"))?
            .with_intra_threads(threads)
            .map_err(|e| anyhow!("{e}"))?;
        if device == Device::Gpu {
            builder = gpu(builder)?;
        }
        let session = builder.commit_from_file(model_file)?;
        // The file for office PCs has a shorter word table and brings the tokenizer that fits it.
        let mut tokenizer = match session.metadata()?.custom("tokenizer") {
            Some(own) => Tokenizer::from_bytes(own),
            None => Tokenizer::from_file(tokenizer_file),
        }
        .map_err(|e| anyhow!("tokenizer: {e}"))?;
        tokenizer
            .with_truncation(Some(TruncationParams { max_length: MAX_TOKENS, ..Default::default() }))
            .map_err(|e| anyhow!("tokenizer: {e}"))?;
        Ok(Model { session, tokenizer })
    }

    /// Unit-length vectors of the texts, in order.
    pub fn embed(&mut self, texts: &[&str]) -> Result<Vec<Vec<f32>>> {
        if texts.is_empty() {
            return Ok(Vec::new());
        }
        let enc = self.tokenizer.encode_batch(texts.to_vec(), true).map_err(|e| anyhow!("tokenizer: {e}"))?;
        self.run(&enc)
    }

    /// Group by token count to avoid padding every GPU batch to the longest passage.
    pub fn embed_sorted(&mut self, texts: &[&str], batch: usize) -> Result<Vec<Vec<f32>>> {
        let enc = self.tokenizer.encode_batch(texts.to_vec(), true).map_err(|e| anyhow!("tokenizer: {e}"))?;
        let mut order: Vec<_> = enc.into_iter().enumerate().collect();
        order.sort_unstable_by_key(|(_, e)| e.len());
        let (ids, enc): (Vec<_>, Vec<_>) = order.into_iter().unzip();
        let mut out = vec![Vec::new(); texts.len()];
        for (indices, chunk) in ids.chunks(batch).zip(enc.chunks(batch)) {
            for (&i, vector) in indices.iter().zip(self.run(chunk)?) {
                out[i] = vector;
            }
        }
        Ok(out)
    }

    fn run(&mut self, enc: &[tokenizers::Encoding]) -> Result<Vec<Vec<f32>>> {
        let n = enc.len();
        let len = enc.iter().map(|e| e.get_ids().len()).max().unwrap_or(1).max(1);
        let mut ids = vec![1i64; n * len]; // 1 = <pad> in bge-m3's vocabulary
        let mut mask = vec![0i64; n * len];
        for (i, e) in enc.iter().enumerate() {
            for (j, &t) in e.get_ids().iter().enumerate() {
                ids[i * len + j] = t as i64;
                mask[i * len + j] = 1;
            }
        }
        let shape = [n as i64, len as i64];
        let outputs = self.session.run(ort::inputs![
            "input_ids" => Tensor::from_array((shape, ids))?,
            "attention_mask" => Tensor::from_array((shape, mask))?,
        ])?;
        let (_, data) = outputs["sentence_embedding"].try_extract_tensor::<f32>()?;
        Ok(data.chunks(DIMS).map(normalize).collect())
    }
}

fn normalize(v: &[f32]) -> Vec<f32> {
    let n = v.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-12);
    v.iter().map(|x| x / n).collect()
}

#[cfg(feature = "gpu")]
fn gpu(b: ort::session::builder::SessionBuilder) -> Result<ort::session::builder::SessionBuilder> {
    b.with_execution_providers([ort::ep::DirectML::default().build().error_on_failure()])
        .map_err(|e| anyhow!("{e}"))
}

#[cfg(not(feature = "gpu"))]
fn gpu(_: ort::session::builder::SessionBuilder) -> Result<ort::session::builder::SessionBuilder> {
    Err(anyhow!("this program was built without the `gpu` feature"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_gives_unit_length() {
        let v = normalize(&[3.0, 4.0]);
        assert!((v[0] - 0.6).abs() < 1e-6 && (v[1] - 0.8).abs() < 1e-6);
    }
}
