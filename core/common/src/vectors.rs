//! How a meaning vector is cut to bytes and bits (`meta.vector_bytes_method`, `vector_bits_method`).

use crate::model::DIMS;

pub const BITS_BYTES: usize = DIMS / 8;
pub const BITS_BLOCK_PASSAGES: usize = 4096;

pub const BYTES_METHOD: &str =
    r#"{"per_vector_scale":"largest absolute value to 127","rounding":"nearest","score":"cosine of the question's floats with the bytes"}"#;
pub const BITS_METHOD: &str = r#"{"bit":"1 when the number is above 0","order":"dimension 0 in the lowest bit of byte 0","score":"number of equal bits"}"#;

/// One signed byte per dimension, scaled so that the largest absolute number becomes 127.
pub fn to_bytes(v: &[f32]) -> Vec<u8> {
    let m = v.iter().fold(0f32, |m, x| m.max(x.abs())).max(1e-12);
    v.iter().map(|x| ((x / m * 127.0).round().clamp(-127.0, 127.0) as i8) as u8).collect()
}

/// One bit per dimension: set when the number is above zero.
pub fn to_bits(v: &[f32]) -> [u8; BITS_BYTES] {
    let mut b = [0u8; BITS_BYTES];
    for (i, x) in v.iter().enumerate() {
        if *x > 0.0 {
            b[i / 8] |= 1 << (i % 8);
        }
    }
    b
}

/// Number of equal bits between two bit vectors (higher is nearer).
pub fn bits_agreement(a: &[u8], b: &[u8]) -> u32 {
    let mut diff = 0u32;
    for (x, y) in a.as_chunks::<8>().0.iter().zip(b.as_chunks::<8>().0) {
        let x = u64::from_le_bytes(*x);
        let y = u64::from_le_bytes(*y);
        diff += (x ^ y).count_ones();
    }
    DIMS as u32 - diff
}

/// Cosine between a unit-length question vector and a passage's bytes.
pub fn cosine_bytes(q: &[f32], bytes: &[u8]) -> f32 {
    let (mut dot, mut nn) = (0f32, 0f32);
    for (a, b) in q.iter().zip(bytes) {
        let b = *b as i8 as f32;
        dot += a * b;
        nn += b * b;
    }
    if nn == 0.0 { 0.0 } else { dot / nn.sqrt() }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unit(seed: u32) -> Vec<f32> {
        let mut x = seed;
        let v: Vec<f32> = (0..DIMS)
            .map(|_| {
                x = x.wrapping_mul(1_103_515_245).wrapping_add(12_345);
                ((x >> 8) % 2000) as f32 / 1000.0 - 1.0
            })
            .collect();
        let n = v.iter().map(|a| a * a).sum::<f32>().sqrt();
        v.iter().map(|a| a / n).collect()
    }

    #[test]
    fn bytes_keep_the_cosine() {
        let (a, b) = (unit(1), unit(2));
        let exact: f32 = a.iter().zip(&b).map(|(x, y)| x * y).sum();
        assert!((cosine_bytes(&a, &to_bytes(&b)) - exact).abs() < 0.01);
        assert!((cosine_bytes(&a, &to_bytes(&a)) - 1.0).abs() < 0.01);
    }

    #[test]
    fn bits_agree_fully_with_themselves() {
        let a = unit(3);
        assert_eq!(bits_agreement(&to_bits(&a), &to_bits(&a)), DIMS as u32);
        let neg: Vec<f32> = a.iter().map(|x| -x).collect();
        assert_eq!(bits_agreement(&to_bits(&a), &to_bits(&neg)), 0);
    }
}
