//! The groups: passages near each other in meaning stand together, so that a question asked of the
//! file server reads a few pieces and not all vectors.

use common::model::DIMS;
use common::vectors::to_bytes;
use rayon::prelude::*;

use crate::codes::{Code, unit};
use crate::first::CENTRE;

/// Rounds of putting the sample to its nearest centre and taking the middle again.
const ROUNDS: usize = 5;
/// Centres that a processor keeps close at hand.
const TILE: usize = 256;

/// The centres in whole numbers, all at one scale, so that sums can be compared.
pub struct Centres(Vec<[i16; DIMS]>);

impl Centres {
    pub fn new(centres: &[[f32; DIMS]]) -> Centres {
        let most = centres.as_flattened().iter().fold(1e-9f32, |m, x| m.max(x.abs()));
        Centres(centres.iter().map(|c| c.map(|x| (x / most * 4000.0) as i16)).collect())
    }

    /// The nearest centre of each vector, by the largest product.
    pub fn nearest(&self, vectors: &[impl AsRef<[u8]> + Sync]) -> Vec<u32> {
        let some = |vectors: &[_]| -> Vec<u32> {
            #[cfg(target_arch = "x86_64")]
            if is_x86_feature_detected!("avx2") {
                // SAFETY: the processor has what the function is compiled for.
                return unsafe { self.nearest_fast(vectors) };
            }
            self.nearest_any(vectors)
        };
        vectors.par_chunks(TILE).flat_map_iter(some).collect()
    }

    #[cfg(target_arch = "x86_64")]
    #[target_feature(enable = "avx2")]
    fn nearest_fast(&self, vectors: &[impl AsRef<[u8]>]) -> Vec<u32> {
        self.nearest_any(vectors)
    }

    #[inline(always)]
    fn nearest_any(&self, vectors: &[impl AsRef<[u8]>]) -> Vec<u32> {
        let wide: Vec<[i16; DIMS]> = vectors.iter().map(|v| std::array::from_fn(|i| v.as_ref()[i] as i8 as i16)).collect();
        let mut best = vec![(i32::MIN, 0); wide.len()];
        for (t, tile) in self.0.chunks(TILE).enumerate() {
            for (x, best) in wide.iter().zip(&mut best) {
                for (c, centre) in tile.iter().enumerate() {
                    let near = x.iter().zip(centre).map(|(a, b)| *a as i32 * *b as i32).sum();
                    if near > best.0 {
                        *best = (near, (t * TILE + c) as u32);
                    }
                }
            }
        }
        best.into_iter().map(|b| b.1).collect()
    }
}

/// The middles of `count` groups of the sample, at length 1.
pub fn train(sample: &[Vec<u8>], count: usize) -> Vec<[f32; DIMS]> {
    let mut centres: Vec<[f32; DIMS]> = (0..count).map(|i| unit(&sample[i * sample.len() / count])).collect();
    for _ in 0..ROUNDS {
        let mut sums = vec![[0f32; DIMS]; count];
        for (vector, group) in sample.iter().zip(Centres::new(&centres).nearest(sample)) {
            sums[group as usize].iter_mut().zip(unit(vector)).for_each(|(s, x)| *s += x);
        }
        for (centre, sum) in centres.iter_mut().zip(sums) {
            let length = sum.iter().map(|x| x * x).sum::<f32>().sqrt();
            if length > 0.0 {
                *centre = sum.map(|x| x / length);
            }
        }
    }
    centres
}

/// The section `centres` of `first`.
pub fn section(centres: &[[f32; DIMS]], mean: &[f32]) -> Vec<u8> {
    let codes: Vec<Code> = centres.iter().map(|c| crate::codes::code(&to_bytes(c), mean)).collect();
    let mut out = Vec::with_capacity(codes.len() * CENTRE);
    codes.iter().for_each(|c| out.extend(c.high));
    codes.iter().for_each(|c| out.extend(c.low));
    codes.iter().for_each(|c| out.extend([c.f1.to_le_bytes(), c.f2.to_le_bytes()].as_flattened()));
    out
}
