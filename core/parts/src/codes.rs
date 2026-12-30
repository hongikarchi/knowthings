//! How a meaning vector is cut to two bits per dimension, and how near such codes are to a question.

use common::model::DIMS;

/// Bytes per passage in `high` and in `low`.
pub const HALF: usize = DIMS / 8;
/// Bytes per passage in `scale`: f1 and f2.
pub const FACTORS: usize = 4;
/// Bytes of a whole code.
pub const CODE: usize = 2 * HALF + FACTORS;
const SCALE: f32 = (1 << 19) as f32;

/// The nearness to the question that a passage's codes give, and its number.
pub type Near = (f32, u32);

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Code {
    pub high: [u8; HALF],
    pub low: [u8; HALF],
    pub f1: u16,
    pub f2: u16,
}

/// The vector of a passage, one signed byte per dimension, at length 1.
pub fn unit(vector: &[u8]) -> [f32; DIMS] {
    let mut x = [0.0; DIMS];
    x.iter_mut().zip(vector).for_each(|(x, b)| *x = *b as i8 as f32);
    let k = 1.0 / x.iter().map(|v| v * v).sum::<f32>().sqrt().max(1e-9);
    x.map(|v| v * k)
}

pub fn code(vector: &[u8], mean: &[f32]) -> Code {
    let mut f = unit(vector);
    f.iter_mut().zip(mean).for_each(|(f, m)| *f -= m);
    let nn: f32 = f.iter().map(|v| v * v).sum();
    let step = (nn / DIMS as f32).sqrt() * 0.996;
    let (mut high, mut low, mut one, mut two) = ([0; HALF], [0; HALF], 0f32, 0f32);
    for (i, f) in f.iter().enumerate() {
        let c = ((f / step).floor().clamp(-2.0, 1.0) + 2.0) as u8;
        high[i / 8] |= (c >> 1) << (i % 8);
        low[i / 8] |= (c & 1) << (i % 8);
        one += f.abs();
        two += f * (c as f32 - 1.5);
    }
    let factor = |sum: f32| (nn / sum.max(1e-9) * SCALE).min(65535.0) as u16;
    Code { high, low, f1: factor(one), f2: factor(two) }
}

/// Codes that stand together: all high halves, all low halves, then f1 and f2 of each.
pub fn split(codes: &[u8]) -> (&[u8], &[u8], &[u8]) {
    let n = codes.len() / CODE;
    let (high, rest) = codes.split_at(n * HALF);
    let (low, scale) = rest.split_at(n * HALF);
    (high, low, scale)
}

/// The vector whose product with a question is what `Question::by_both` gives.
pub fn vector(high: &[u8], low: &[u8], f2: u16, mean: &[f32]) -> [f32; DIMS] {
    let bit = |half: &[u8], i: usize| (half[i / 8] >> (i % 8) & 1) as f32;
    std::array::from_fn(|i| mean[i] + f2 as f32 / SCALE * (2.0 * bit(high, i) + bit(low, i) - 1.5))
}

/// The question in whole numbers of `B` bits, bit by bit, so that a sum over the set bits of a code
/// is a count of common bits.
struct Planes<const B: usize> {
    planes: [[u64; DIMS / 64]; B],
    least: f32,
    step: f32,
}

impl<const B: usize> Planes<B> {
    fn new(q: &[f32]) -> Planes<B> {
        let (least, most) = q.iter().fold((f32::MAX, f32::MIN), |(a, b), x| (a.min(*x), b.max(*x)));
        let step = ((most - least) / ((1 << B) - 1) as f32).max(1e-12);
        let mut planes = [[0; DIMS / 64]; B];
        for (i, x) in q.iter().enumerate() {
            let v = ((x - least) / step).round() as u64;
            planes.iter_mut().enumerate().for_each(|(b, p)| p[i / 64] |= (v >> b & 1) << (i % 64));
        }
        Planes { planes, least, step }
    }

    /// The sum of the question's numbers where `bits` is set.
    #[inline(always)]
    fn sum(&self, bits: &[u8]) -> f32 {
        let (mut set, mut common) = (0, [0; B]);
        for (i, w) in bits.as_chunks().0.iter().enumerate() {
            let w = u64::from_le_bytes(*w);
            set += w.count_ones();
            for (common, plane) in common.iter_mut().zip(&self.planes) {
                *common += (w & plane[i]).count_ones();
            }
        }
        let all: u32 = common.iter().enumerate().map(|(b, n)| n << b).sum();
        all as f32 * self.step + set as f32 * self.least
    }
}

pub struct Question {
    coarse: Planes<4>,
    fine: Planes<8>,
    /// The sum of its numbers, and its product with the mean of all vectors.
    sum: f32,
    mean: f32,
}

impl Question {
    pub fn new(q: &[f32], mean: &[f32]) -> Question {
        let dot = q.iter().zip(mean).map(|(a, b)| a * b).sum();
        Question { coarse: Planes::new(q), fine: Planes::new(q), sum: q.iter().sum(), mean: dot }
    }

    /// The nearness of passages that follow each other by the high bits alone. `scale` holds f1 and
    /// f2 of each. `take` gets the place among them.
    pub fn by_high(&self, high: &[u8], scale: &[u8], take: impl FnMut(usize, f32)) {
        #[cfg(target_arch = "x86_64")]
        if is_x86_feature_detected!("avx2") && is_x86_feature_detected!("popcnt") {
            // SAFETY: the processor has what the function is compiled for.
            return unsafe { self.by_high_fast(high, scale, take) };
        }
        self.by_high_any(high, scale, take)
    }

    #[cfg(target_arch = "x86_64")]
    #[target_feature(enable = "avx2,popcnt")]
    fn by_high_fast(&self, high: &[u8], scale: &[u8], take: impl FnMut(usize, f32)) {
        self.by_high_any(high, scale, take)
    }

    #[inline(always)]
    fn by_high_any(&self, high: &[u8], scale: &[u8], mut take: impl FnMut(usize, f32)) {
        for (i, (high, scale)) in high.as_chunks::<HALF>().0.iter().zip(scale.as_chunks::<FACTORS>().0).enumerate() {
            let f1 = u16::from_le_bytes([scale[0], scale[1]]);
            take(i, f1 as f32 / SCALE * (2.0 * self.coarse.sum(high) - self.sum) + self.mean);
        }
    }

    /// The nearness of one passage by both bits.
    pub fn by_both(&self, high: &[u8], low: &[u8], f2: u16) -> f32 {
        #[cfg(target_arch = "x86_64")]
        if is_x86_feature_detected!("avx2") && is_x86_feature_detected!("popcnt") {
            // SAFETY: the processor has what the function is compiled for.
            return unsafe { self.by_both_fast(high, low, f2) };
        }
        self.by_both_any(high, low, f2)
    }

    #[cfg(target_arch = "x86_64")]
    #[target_feature(enable = "avx2,popcnt")]
    fn by_both_fast(&self, high: &[u8], low: &[u8], f2: u16) -> f32 {
        self.by_both_any(high, low, f2)
    }

    #[inline(always)]
    fn by_both_any(&self, high: &[u8], low: &[u8], f2: u16) -> f32 {
        f2 as f32 / SCALE * (2.0 * self.fine.sum(high) + self.fine.sum(low) - 1.5 * self.sum) + self.mean
    }
}

/// Keeps the `k` nearest and those as near as the last of them, so that the numbers of the passages
/// decide nothing. In no order.
pub fn keep_nearest<S: Copy + PartialOrd, T>(all: &mut Vec<(S, T)>, k: usize) {
    if k == 0 || all.len() <= k {
        return all.truncate(k);
    }
    all.select_nth_unstable_by(k - 1, |a, b| b.0.partial_cmp(&a.0).unwrap());
    let (last, mut end) = (all[k - 1].0, k);
    for i in k..all.len() {
        if all[i].0 == last {
            all.swap(i, end);
            end += 1;
        }
    }
    all.truncate(end);
}

/// Collects the `k` nearest without keeping all.
pub struct Nearest {
    k: usize,
    limit: usize,
    least: f32,
    pub found: Vec<Near>,
}

impl Nearest {
    pub fn new(k: usize) -> Nearest {
        Nearest { k, limit: 4 * k.max(1), least: f32::MIN, found: Vec::new() }
    }

    #[inline(always)]
    pub fn add(&mut self, near: f32, passage: u32) {
        if near >= self.least {
            self.found.push((near, passage));
            if self.found.len() >= self.limit {
                self.settle();
            }
        }
    }

    fn settle(&mut self) {
        keep_nearest(&mut self.found, self.k);
        if self.found.len() >= self.k {
            self.least = self.found.iter().fold(f32::MAX, |m, x| m.min(x.0));
        }
        self.limit = self.limit.max(2 * self.found.len());
    }

    pub fn join(mut self, other: Nearest) -> Nearest {
        self.found.extend(other.found);
        self.settle();
        self
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// A made-up vector of length 1.
    pub fn vector(seed: u32) -> Vec<f32> {
        let mut x = seed.wrapping_mul(2_654_435_761) | 1;
        let mut next = || {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            (x >> 8) as f32 / (1 << 24) as f32 - 0.5
        };
        let v: Vec<f32> = (0..DIMS).map(|_| next() + next()).collect();
        let n = v.iter().map(|a| a * a).sum::<f32>().sqrt();
        v.iter().map(|a| a / n).collect()
    }

    #[test]
    fn codes_stand_for_the_cosine() {
        let mean: Vec<f32> = vector(9).iter().map(|x| x * 0.3).collect();
        let near = |a: &[f32], b: &[f32], w: f32| -> Vec<f32> {
            let v: Vec<f32> = a.iter().zip(b).map(|(a, b)| a + w * b).collect();
            let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
            v.iter().map(|x| x / n).collect()
        };
        let q = vector(1);
        let question = Question::new(&q, &mean);
        for (seed, share) in [(2, 0.0), (3, 0.5), (4, 1.0), (5, 3.0), (6, -1.0)] {
            let x = near(&vector(seed), &q, share);
            let bytes = common::vectors::to_bytes(&x);
            let c = code(&bytes, &mean);
            let exact: f32 = x.iter().zip(&q).map(|(a, b)| a * b).sum();
            let both = question.by_both(&c.high, &c.low, c.f2);
            assert!((both - exact).abs() < 0.04, "both bits {both} for {exact}");
            let scale = [c.f1.to_le_bytes(), c.f2.to_le_bytes()].concat();
            let mut one = 0.0;
            question.by_high(&c.high, &scale, |i, v| one = v + i as f32);
            assert!((one - exact).abs() < 0.08, "high bits {one} for {exact}");

            // What the counts stand for, number by number.
            let plain: f32 = super::vector(&c.high, &c.low, c.f2, &mean).iter().zip(&q).map(|(a, b)| a * b).sum();
            assert!((plain - both).abs() < 0.002);
        }
    }

    /// What a processor with AVX2 counts is to the last bit what any other counts.
    #[test]
    fn every_processor_gives_the_same_numbers() {
        let mean: Vec<f32> = vector(7).iter().map(|x| x * 0.4).collect();
        let codes: Vec<Code> = (0..300).map(|i| code(&common::vectors::to_bytes(&vector(100 + i)), &mean)).collect();
        let high: Vec<u8> = codes.iter().flat_map(|c| c.high).collect();
        let scale: Vec<u8> = codes.iter().flat_map(|c| [c.f1.to_le_bytes(), c.f2.to_le_bytes()].concat()).collect();
        for seed in 1..20 {
            let question = Question::new(&vector(seed), &mean);
            let (mut fast, mut plain) = (Vec::new(), Vec::new());
            question.by_high(&high, &scale, |i, v| fast.push((i, v.to_bits())));
            question.by_high_any(&high, &scale, |i, v| plain.push((i, v.to_bits())));
            assert!(fast == plain && fast.len() == codes.len());
            for c in &codes {
                assert_eq!(question.by_both(&c.high, &c.low, c.f2).to_bits(), question.by_both_any(&c.high, &c.low, c.f2).to_bits());
            }
        }
    }

    #[test]
    fn equal_ones_at_the_end_all_stay() {
        let mut nearest = Nearest::new(3);
        for (p, near) in [5.0, 1.0, 4.0, 2.0, 2.0, 0.0, 2.0, 1.0, 2.0, 0.5, 0.2, 0.1, 1.0].into_iter().enumerate() {
            nearest.add(near, p as u32);
        }
        let mut found = nearest.join(Nearest::new(3)).found;
        found.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        assert_eq!(found, [(5.0, 0), (4.0, 2), (2.0, 3), (2.0, 4), (2.0, 6), (2.0, 8)]);
    }
}
