import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { MonthPicker } from './MonthPicker';

// The registry's sample: December 2026 chosen, with a fixed "now" so the picture does not change.
const sample = (p: Record<string, any>) => (
  <MonthPicker defaultValue="2026-12" now="2026-12" {...p} />
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="month-picker" is the hook of UI.init; stepping the year and choosing a month are React state here.
  expect(matchRegistry('month-picker', sample, { ignoreData: ['ui'] })).toEqual([]);
});

test('every variant is the registry markup: the year, the twelve months, this month and the chosen one', () => {
  for (const v of registryVariants('month-picker'))
    expect(normalizeMarkup(renderToStaticMarkup(sample(v.changed)))).toBe(
      normalizeMarkup(v.html.replace(' data-ui="month-picker"', '')),
    );
});

test('the year shown follows the chosen month unless given', () => {
  expect(renderToStaticMarkup(<MonthPicker defaultValue="2025-03" now="2026-12" />)).toContain(
    '<b class="ui-tabular">2025</b>',
  );
  expect(renderToStaticMarkup(<MonthPicker value="2025-03" year={2027} />)).toContain(
    'data-year="2027"',
  );
});
