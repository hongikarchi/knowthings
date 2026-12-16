import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { Timeline, type TimelineEntry } from './Timeline';

const items: TimelineEntry[] = [
  { time: '12.10', content: '도면 3장 올림', who: '김' },
  { time: '12.08', content: '중간 회의', who: '이' },
  { time: '12.03', content: '착수', who: '박' },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('timeline', (p) => <Timeline items={items} {...p} />)).toEqual([]);
});

test('the entries are the registry entries on either line', () => {
  for (const v of registryVariants('timeline')) {
    const got = renderToStaticMarkup(<Timeline items={items} {...v.changed} />);
    expect(got.replace(/data-latest=""/g, 'data-latest')).toBe(v.html);
  }
});
