import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { DatePresets } from './DatePresets';

test('the root matches the registry for the defaults', () => {
  // data-ui="radios" is the hook of UI.init; choosing and moving between chips are React state here.
  expect(
    matchRegistry('date-presets', (p) => <DatePresets defaultValue="week" {...p} />, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test('the chips are the registry chips, the chosen one alone in the tab order', () => {
  for (const v of registryVariants('date-presets'))
    expect(
      normalizeMarkup(renderToStaticMarkup(<DatePresets defaultValue="week" {...v.changed} />)),
    ).toBe(normalizeMarkup(v.html.replace(' data-ui="radios"', '')));
});

test('with none chosen the first chip is in the tab order, so the group can be reached', () => {
  const html = renderToStaticMarkup(<DatePresets />);
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  expect(html).toContain('data-value="today" aria-checked="false" tabindex="0"');
});

test('a name given replaces the default one', () => {
  expect(renderToStaticMarkup(<DatePresets aria-label="보는 기간" />)).toContain(
    'aria-label="보는 기간"',
  );
});
