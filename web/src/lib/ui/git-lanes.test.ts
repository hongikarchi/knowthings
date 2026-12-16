import { expect, test } from 'vitest';
import { layout, type Commit } from './git-lanes';

const c = (id: string, ...parents: string[]): Commit => ({ id, parents, message: id, date: '' });

// The SVG of a row is as wide as the lanes: every x a line reaches must lie inside it.
const inside = (commits: Commit[]) => {
  const m = layout(commits),
    width = 12 * 2 + (m.lanes - 1) * 16;
  const xs = m.lines.flatMap((l) =>
    [...l.d.matchAll(/([MLQHV])([^MLQHV]+)/g)].flatMap(([, cmd, args]) => {
      const n = (args ?? '').split(/[ ,]+/).filter(Boolean).map(Number);
      if (cmd === 'H') return n;
      if (cmd === 'V') return [];
      return n.filter((_, i) => i % 2 === 0);
    }),
  );
  return Math.max(...xs) <= width;
};

test('a line to a parent that lands in a lower column stays inside the graph', () => {
  expect(inside([c('A', 'B', 'C'), c('B', 'C'), c('C')])).toBe(true);
  expect(inside([c('A', 'B', 'C', 'D'), c('B', 'D'), c('C'), c('D')])).toBe(true);
});

test('branches off one commit take a column each and join it again', () => {
  const m = layout([c('M', 'B', 'F'), c('F', 'E'), c('B', 'A'), c('E', 'A'), c('G', 'A'), c('A')]);
  expect(m.col).toEqual([0, 1, 0, 1, 2, 0]);
  expect(m.lanes).toBe(3);
});
