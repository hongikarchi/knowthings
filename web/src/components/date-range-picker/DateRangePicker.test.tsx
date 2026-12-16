import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { DateRangePicker } from './DateRangePicker';

// The registry's sample: 14 to 18 December 2026, with a fixed today so the picture does not change.
const sample = (p: Record<string, any>) => (
  <DateRangePicker
    label="전시 기간"
    defaultValue={{ from: '2026-12-14', to: '2026-12-18' }}
    today="2026-12-10"
    {...p}
  />
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="date-range-picker" is the hook of UI.init; opening and choosing are React state here.
  expect(matchRegistry('date-range-picker', sample, { ignoreData: ['ui'] })).toEqual([]);
});

/** What differs on purpose: UI.init's hooks, the ids, and the popover. The registry's button opens its panel with
    popovertarget; here the state opens it (popover="manual"), and the button is named by the label and the value. */
const strip = (html: string) =>
  normalizeMarkup(
    html
      .replace(/>\s+</g, '><')
      .replace(/ (data-ui|id|popovertarget|aria-labelledby)="[^"]*"/g, '')
      .replace(/ popover(="[^"]*")?/g, ' popover'),
  );

test('closed, it is the registry field: label, start, end, day count, and the range grid in its panel', () => {
  const closed = registryVariants('date-range-picker').find((v) => !v.changed.expanded)!;
  expect(strip(renderToStaticMarkup(sample({})))).toBe(strip(closed.html));
});

test('without a range the field says so', () => {
  expect(renderToStaticMarkup(<DateRangePicker label="기간" />)).toContain('기간을 고르세요');
});

test('open, the root says so and the panel is the live one, shown in the top layer once the page runs', () => {
  const html = renderToStaticMarkup(sample({ expanded: 'true' }));
  expect(html).toContain('data-expanded="true"');
  expect(html).toContain('aria-expanded="true"');
  expect(html).toMatch(/class="ui-float ui-date-picker__pop"[^>]*popover="manual"/);
});
