import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { MonthView } from './MonthView';

// what the registry's sample month holds, with its fixed today
const days = {
  '2026-12-03': { names: ['구조 검토'] },
  '2026-12-07': { late: 2 },
  '2026-12-09': { late: 1 },
  '2026-12-10': { due: 1 },
  '2026-12-14': { names: ['설계 회의'], due: 3 },
  '2026-12-16': { due: 2 },
  '2026-12-18': { names: ['중간 도면 제출과 설명서 묶기', '모형 사진 찍기', '패널 출력'], due: 4 },
  '2026-12-22': { names: ['현장 답사'] },
  '2026-12-29': { due: 1 },
  '2027-01-07': { names: ['모형 반입'] },
};
const sample = (p: Record<string, any>) => (
  <MonthView defaultValue="2026-12-14" today="2026-12-10" days={days} {...p} />
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('month-view', sample, { ignoreData: ['ui'] })).toEqual([]);
});

test('every variant is the registry month whole', () => {
  for (const v of registryVariants('month-view'))
    expect(normalizeMarkup(renderToStaticMarkup(sample(v.changed))).split('><')).toEqual(
      normalizeMarkup(v.html.replace(' data-ui="month-view"', '')).split('><'),
    );
});

test('one day is in the tab order: the chosen one, else today, else the first of the month', () => {
  const stops = (p: Record<string, any>) =>
    [...renderToStaticMarkup(sample(p)).matchAll(/<button[^>]*data-date="([\d-]+)"[^>]*>/g)]
      .filter((m) => /tabindex="0"/i.test(m[0]))
      .map((m) => m[1]);
  expect(stops({})).toEqual(['2026-12-14']);
  expect(stops({ defaultValue: undefined })).toEqual(['2026-12-10']);
  expect(stops({ month: '2026-08' })).toEqual(['2026-08-01']);
});

test('a month of six weeks has six rows, and the words are the project’s own', () => {
  const html = renderToStaticMarkup(
    <MonthView
      month="2026-08"
      today="2026-12-10"
      lateWord="넘김"
      days={{ '2026-08-31': { late: 2 } }}
    />,
  );
  expect(html.match(/data-date=/g)).toHaveLength(42);
  expect(html).toContain('aria-label="8월 31일 (월), 넘김 2건"');
});
