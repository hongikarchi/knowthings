//! Cuts the 8-bit meaning model down to what an office PC needs (ADR-020, decision 7): the rows of
//! its word table that Korean, English, Chinese characters and signs use, and the tokenizer for them
//! inside the same file. The rest of the file is kept byte for byte.

use std::path::Path;

use anyhow::{Context, Result, ensure};
use common::model::{DIMS, Device, Model};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

const WORDS: &str = "0.auto_model.embeddings.word_embeddings.weight_quantized";
const POSITIONS: &str = "0.auto_model.embeddings.position_embeddings.weight_quantized";
/// 512 tokens, after the two places that this kind of model leaves out.
const POSITION_ROWS: usize = 514;

/// small-model <model.onnx> <tokenizer.json> <questions dir> <out folder>
pub fn make(a: &[String]) -> Result<()> {
    let (whole, tokenizer, out) = (Path::new(&a[0]), Path::new(&a[1]), Path::new(&a[3]));
    let mut words: Value = serde_json::from_slice(&std::fs::read(tokenizer)?)?;
    let rows = keep_words(&mut words)?;
    let model = shrink(&std::fs::read(whole)?, &rows, &words.to_string())?;
    std::fs::create_dir_all(out)?;
    let hash = format!("{:x}", Sha256::digest(&model));
    let small = out.join(format!("model-{}.onnx", &hash[..12]));
    std::fs::write(&small, &model)?;
    let packed = zstd::encode_all(&model[..], 12)?;
    std::fs::write(small.with_extension("onnx.zst"), &packed)?;
    println!("{} words, {} bytes, {} to download", rows.len(), model.len(), packed.len());

    let mut before = Model::load(whole, tokenizer, 8, Device::Cpu)?;
    let mut after = Model::load(&small, tokenizer, 8, Device::Cpu)?;
    let mut questions = crate::judge::judging_questions(Path::new(&a[2]), "tuning")?;
    questions.extend(crate::judge::judging_questions(Path::new(&a[2]), "judging")?);
    let mut same = 0;
    for q in &questions {
        same += usize::from(before.embed(&[&q.q])? == after.embed(&[&q.q])?);
    }
    println!("the same vector for {same} of {} questions", questions.len());
    Ok(())
}

fn used(c: char) -> bool {
    matches!(c, '\0'..='\x7f' | '\u{a0}'..='\u{bf}' | '×' | '÷' | '\u{1100}'..='\u{11ff}' | '\u{2000}'..='\u{2e7f}'
        | '\u{3000}'..='\u{303f}' | '\u{3130}'..='\u{318f}' | '\u{3200}'..='\u{9fff}' | '\u{ac00}'..='\u{d7a3}'
        | '\u{f900}'..='\u{faff}' | '\u{ff00}'..='\u{ff65}')
}

/// Leaves only the used words in the tokenizer and returns their old rows. A text of used
/// characters is cut into the same words as before; another word falls apart into smaller ones.
fn keep_words(tokenizer: &mut Value) -> Result<Vec<usize>> {
    let vocab = tokenizer["model"]["vocab"].as_array_mut().context("no word list")?;
    let word = |entry: &Value| entry[0].as_str().unwrap_or_default().to_owned();
    let rows: Vec<usize> = (0..vocab.len()).filter(|i| word(&vocab[*i]).chars().all(used)).collect();
    // <s>, <pad>, </s> and <unk>, which the model and the tokenizer name by their numbers.
    ensure!(rows.starts_with(&[0, 1, 2, 3]), "unexpected word list");
    *vocab = rows.iter().map(|i| vocab[*i].take()).collect();
    let names: Vec<String> = vocab.iter().map(word).collect();
    for token in tokenizer["added_tokens"].as_array_mut().context("no added tokens")? {
        token["id"] = json!(names.iter().position(|n| token["content"] == json!(n)).context("a lost token")?);
    }
    Ok(rows)
}

/// A field of a protobuf message: its number, all its bytes, and what they hold.
type Field<'a> = (u64, &'a [u8], &'a [u8]);

fn varint(bytes: &[u8], at: &mut usize) -> Result<u64> {
    let mut value = 0;
    for shift in (0..64).step_by(7) {
        let byte = *bytes.get(*at).context("cut off")?;
        *at += 1;
        value |= u64::from(byte & 127) << shift;
        if byte < 128 {
            return Ok(value);
        }
    }
    anyhow::bail!("bad number")
}

fn fields(message: &[u8]) -> Result<Vec<Field<'_>>> {
    let (mut found, mut at) = (Vec::new(), 0);
    while at < message.len() {
        let start = at;
        let key = varint(message, &mut at)?;
        let mut body = at;
        let length = match key & 7 {
            0 => {
                varint(message, &mut at)?;
                at - body
            }
            1 => 8,
            2 => {
                let n = varint(message, &mut at)? as usize;
                body = at;
                n
            }
            5 => 4,
            kind => anyhow::bail!("unknown field kind {kind}"),
        };
        at = body.checked_add(length).filter(|end| *end <= message.len()).context("cut off")?;
        found.push((key >> 3, &message[start..at], &message[body..at]));
    }
    Ok(found)
}

fn put_number(out: &mut Vec<u8>, mut value: usize) {
    while value > 127 {
        out.push(value as u8 | 128);
        value >>= 7;
    }
    out.push(value as u8);
}

fn put(out: &mut Vec<u8>, field: usize, body: &[u8]) {
    put_number(out, field << 3 | 2);
    put_number(out, body.len());
    out.extend_from_slice(body);
}

/// ONNX: a model holds its graph in field 7 and notes in 14, a graph its tables in 5.
fn shrink(model: &[u8], words: &[usize], tokenizer: &str) -> Result<Vec<u8>> {
    let positions: Vec<usize> = (0..POSITION_ROWS).collect();
    let mut out = Vec::with_capacity(model.len());
    let mut cut = 0;
    for (number, all, body) in fields(model)? {
        if number != 7 {
            out.extend_from_slice(all);
            continue;
        }
        let mut graph = Vec::with_capacity(body.len());
        for (number, all, table) in fields(body)? {
            let name = if number == 5 { fields(table)?.iter().find(|f| f.0 == 8).map(|f| f.2) } else { None };
            let rows = match name {
                Some(n) if n == WORDS.as_bytes() => words,
                Some(n) if n == POSITIONS.as_bytes() => &positions,
                _ => {
                    graph.extend_from_slice(all);
                    continue;
                }
            };
            put(&mut graph, 5, &cut_table(table, rows)?);
            cut += 1;
        }
        put(&mut out, 7, &graph);
    }
    ensure!(cut == 2, "the word table or the places are missing");
    let mut note = Vec::new();
    put(&mut note, 1, b"tokenizer");
    put(&mut note, 2, tokenizer.as_bytes());
    put(&mut out, 14, &note);
    Ok(out)
}

/// A table holds its sizes in field 1, one after the other, and its bytes in 9.
fn cut_table(table: &[u8], rows: &[usize]) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    let mut sizes = 0;
    for (number, all, body) in fields(table)? {
        match number {
            1 if sizes == 0 => {
                put_number(&mut out, 1 << 3);
                put_number(&mut out, rows.len());
                sizes += 1;
            }
            9 => {
                let mut kept = Vec::with_capacity(rows.len() * DIMS);
                for row in rows {
                    kept.extend_from_slice(body.get(row * DIMS..(row + 1) * DIMS).context("a table that is too short")?);
                }
                put(&mut out, 9, &kept);
            }
            _ => out.extend_from_slice(all),
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_used_words_stay_and_everything_else_is_untouched() -> Result<()> {
        let mut tokenizer = json!({
            "added_tokens": [{"id": 0, "content": "<s>"}, {"id": 7, "content": "<mask>"}],
            "model": {"unk_id": 3, "vocab": [
                ["<s>", 0.0], ["<pad>", 0.0], ["</s>", 0.0], ["<unk>", 0.0],
                ["▁도면", -1.0], ["мир", -2.0], ["設計", -3.0], ["<mask>", 0.0]
            ]}
        });
        let rows = keep_words(&mut tokenizer)?;
        assert_eq!(rows, [0, 1, 2, 3, 4, 6, 7]);
        assert_eq!(tokenizer["model"]["vocab"][5], json!(["設計", -3.0]));
        assert_eq!(tokenizer["added_tokens"][1]["id"], 6);

        let table = |name: &str, rows: usize| {
            let mut t = Vec::new();
            for size in [rows, DIMS] {
                put_number(&mut t, 1 << 3);
                put_number(&mut t, size);
            }
            put(&mut t, 8, name.as_bytes());
            put(&mut t, 9, &(0..rows).flat_map(|r| vec![r as u8; DIMS]).collect::<Vec<_>>());
            let mut field = Vec::new();
            put(&mut field, 5, &t);
            field
        };
        let mut graph = Vec::new();
        put(&mut graph, 1, b"a step");
        let other = table("other", 3);
        let parts = [graph, table(WORDS, 8), other.clone(), table(POSITIONS, 600)].concat();
        let mut model = vec![1 << 3, 6];
        put(&mut model, 7, &parts);

        let small = shrink(&model, &rows, "words")?;
        let top = fields(&small)?;
        assert_eq!(top.iter().map(|f| f.0).collect::<Vec<_>>(), [1, 7, 14]);
        let graph = fields(top[1].2)?;
        assert_eq!((graph[0].2, graph[2].1), (&b"a step"[..], &other[..]));
        let words = fields(graph[1].2)?;
        assert_eq!((words[0].2, words[2].2), (&[7][..], WORDS.as_bytes()));
        assert_eq!(words[3].2.iter().step_by(DIMS).copied().collect::<Vec<_>>(), [0, 1, 2, 3, 4, 6, 7]);
        assert_eq!(fields(graph[3].2)?[3].2.len(), POSITION_ROWS * DIMS);
        assert!(shrink(&small[..small.len() - 1], &rows, "words").is_err());
        Ok(())
    }
}
