//! Numbers of changing length: seven bits a byte, the low ones first.

use anyhow::{Context, Result};

pub fn put(out: &mut Vec<u8>, mut n: u64) {
    while n >= 128 {
        out.push(n as u8 | 128);
        n >>= 7;
    }
    out.push(n as u8);
}

/// Small for small differences of either sign.
pub fn put_signed(out: &mut Vec<u8>, n: i64) {
    put(out, (n << 1 ^ n >> 63) as u64);
}

/// Reads on from where the last read ended.
pub struct Reader<'a>(pub &'a [u8]);

impl<'a> Reader<'a> {
    pub fn take(&mut self, n: usize) -> Result<&'a [u8]> {
        let (taken, rest) = self.0.split_at_checked(n).context("part ends early")?;
        self.0 = rest;
        Ok(taken)
    }

    pub fn byte(&mut self) -> Result<u8> {
        Ok(self.take(1)?[0])
    }

    pub fn number(&mut self) -> Result<u64> {
        let (mut n, mut shift) = (0, 0);
        loop {
            let b = self.byte()?;
            n |= ((b & 127) as u64) << shift;
            if b < 128 {
                return Ok(n);
            }
            shift += 7;
            anyhow::ensure!(shift < 64, "bad number");
        }
    }

    pub fn signed(&mut self) -> Result<i64> {
        let n = self.number()?;
        Ok((n >> 1) as i64 ^ -((n & 1) as i64))
    }

    /// `n` numbers that follow each other.
    pub fn numbers(&mut self, n: usize) -> Result<Vec<u32>> {
        (0..n).map(|_| Ok(self.number()? as u32)).collect()
    }
}

pub fn u16s(bytes: &[u8]) -> impl Iterator<Item = u16> {
    bytes.as_chunks().0.iter().map(|b| u16::from_le_bytes(*b))
}

pub fn u32s(bytes: &[u8]) -> impl Iterator<Item = u32> {
    bytes.as_chunks().0.iter().map(|b| u32::from_le_bytes(*b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_come_back() {
        let (mut out, signed) = (Vec::new(), [0, -1, 1, 63, -64, 64, i64::MIN, i64::MAX]);
        let plain = [0, 1, 127, 128, 300, u32::MAX as u64, u64::MAX];
        plain.iter().for_each(|n| put(&mut out, *n));
        signed.iter().for_each(|n| put_signed(&mut out, *n));
        assert_eq!(out[..5], [0, 1, 127, 128, 1]);
        let mut r = Reader(&out);
        assert!(plain.iter().all(|n| r.number().unwrap() == *n) && signed.iter().all(|n| r.signed().unwrap() == *n));
        assert!(r.0.is_empty() && r.number().is_err());
    }
}
