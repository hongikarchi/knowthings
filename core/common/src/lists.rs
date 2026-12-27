/// Rows of numbers of different lengths, kept end to end.
#[derive(Default)]
pub struct Lists {
    ends: Vec<u32>,
    items: Vec<u32>,
}

impl Lists {
    /// `pairs` gives (row, item); items keep their order within a row.
    pub fn new(rows: usize, pairs: impl Iterator<Item = (u32, u32)> + Clone) -> Lists {
        let mut at = vec![0u32; rows + 1];
        for (r, _) in pairs.clone() {
            at[r as usize + 1] += 1;
        }
        for r in 0..rows {
            at[r + 1] += at[r];
        }
        let mut items = vec![0; at[rows] as usize];
        for (r, x) in pairs {
            items[at[r as usize] as usize] = x;
            at[r as usize] += 1;
        }
        at.pop();
        Lists { ends: at, items }
    }

    /// One more row at the end.
    pub fn push(&mut self, row: impl IntoIterator<Item = u32>) {
        self.items.extend(row);
        self.ends.push(self.items.len() as u32);
    }

    pub fn row(&self, r: usize) -> &[u32] {
        let start = if r == 0 { 0 } else { self.ends[r - 1] };
        &self.items[start as usize..self.ends[r] as usize]
    }

    pub fn rows(&self) -> usize {
        self.ends.len()
    }

    /// The same pairs the other way round, for items below `rows`.
    pub fn turned(&self, rows: usize) -> Lists {
        Lists::new(rows, (0..self.rows()).flat_map(|r| self.row(r).iter().map(move |&x| (x, r as u32))))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_keep_rows_and_order() {
        let l = Lists::new(3, [(2, 7), (0, 5), (2, 6)].into_iter());
        assert_eq!((l.row(0), l.row(1), l.row(2)), (&[5][..], &[][..], &[7, 6][..]));
        let mut same = Lists::default();
        for row in [&[5][..], &[], &[7, 6]] {
            same.push(row.iter().copied());
        }
        assert!((0..3).all(|r| l.row(r) == same.row(r)) && same.rows() == 3);
    }
}
