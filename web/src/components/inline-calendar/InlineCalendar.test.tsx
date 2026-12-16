import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { InlineCalendar } from './InlineCalendar';

const events = {
  '2026-12-03': '구조 검토',
  '2026-12-14': '설계 회의',
  '2026-12-18': '도면 제출',
  '2026-12-22': '현장 답사',
};
// The registry's samples use a fixed today (10 December 2026) so the picture does not change from day to day.
const sample = (p: Record<string, any>) => (
  <InlineCalendar defaultValue="2026-12-14" events={events} today="2026-12-10" {...p} />
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="calendar" is the hook of UI.init; stepping months and choosing a day are React state here.
  expect(matchRegistry('inline-calendar', sample, { ignoreData: ['ui'] })).toEqual([]);
});

test('every variant is the registry month: head, weekdays, days with today, the chosen day and the dots', () => {
  // The registry's markup has a line break between head and grid.
  for (const v of registryVariants('inline-calendar'))
    expect(normalizeMarkup(renderToStaticMarkup(sample(v.changed)))).toBe(
      normalizeMarkup(v.html.replace(' data-ui="calendar"', '').replace(/>\s+</g, '><')),
    );
});

test('the month shown follows the chosen day unless given', () => {
  expect(renderToStaticMarkup(<InlineCalendar defaultValue="2027-02-03" />)).toContain(
    'aria-label="2027년 2월"',
  );
  expect(renderToStaticMarkup(<InlineCalendar value="2027-02-03" month="2027-03" />)).toContain(
    'aria-label="2027년 3월"',
  );
});
