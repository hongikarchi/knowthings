import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { GitGraph, type Commit } from './GitGraph';

/* the registry's short sample history (src/lib/ui/topics/code.ts) */
const hex = (n: number) => ((n * 2654435761) >>> 0).toString(16).padStart(8, '0').slice(0, 7);
const day = (n: number) => {
  const d = new Date(Date.UTC(2026, 11, 14 - n));
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
};
const commits: Commit[] = [
  {
    id: hex(7),
    parents: [hex(5), hex(6)],
    message: '단면도 갈래 합치기',
    date: day(0),
    refs: ['main'],
    head: true,
  },
  { id: hex(6), parents: [hex(4)], message: '단면도 번호 매김', date: day(1), refs: ['feature-a'] },
  { id: hex(5), parents: [hex(2)], message: '표지 글자 크기 고침', date: day(1) },
  { id: hex(4), parents: [hex(2)], message: '단면도 추가', date: day(2) },
  { id: hex(3), parents: [hex(2)], message: '범례 초안', date: day(3), refs: ['feature-b'] },
  { id: hex(2), parents: [hex(1)], message: '평면도 치수 고침', date: day(4) },
  { id: hex(1), parents: [], message: '처음 올림', date: day(5) },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui: the registry's keys are wired by UI.init; here they are React state (ADR-005, "Behaviour").
  expect(
    matchRegistry('git-graph', (p) => <GitGraph commits={commits} {...p} />, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test('the whole markup is the registry markup in every state', () => {
  for (const v of registryVariants('git-graph')) {
    const got = renderToStaticMarkup(<GitGraph commits={commits} {...v.changed} />);
    expect(got).toBe(v.html.replace(' data-ui="git-graph"', ''));
  }
});

test('the chosen commit is current and holds the tab stop', () => {
  const html = renderToStaticMarkup(<GitGraph commits={commits} selected={hex(5)} />);
  expect(html).toMatch(new RegExp(`data-commit="${hex(5)}" aria-current="true" tabindex="0"`));
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
});

test('the tab stop stays on a row when the history is shorter than before', () => {
  const html = renderToStaticMarkup(<GitGraph commits={commits.slice(-2)} selected={hex(7)} />);
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
});

test('the rows are read in the words given', () => {
  const html = renderToStaticMarkup(
    <GitGraph
      commits={[{ id: 'abcdef123', parents: [], message: '처음', date: '12.14', refs: ['main'] }]}
      words={{ commit: '파일 수정', branch: '갈래' }}
    />,
  );
  expect(html).toContain('aria-label="처음, 갈래 main, 12.14, 파일 수정 abcdef1"');
});
