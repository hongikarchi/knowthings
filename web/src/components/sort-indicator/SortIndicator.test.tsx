import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, rootOf } from '../../lib/catalog/markup';
import { SortIndicator } from './SortIndicator';

/** The registry's sort indicator inside its demo column header, from its own root on. */
const own = (html: string) => html.slice(html.indexOf('<span class="ui-sort-indicator"'));

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws the arrow inside a demo column header (span.demo-ind-sorthead, with the word 날짜), so its
  // root is that header; every variant is compared from the arrow's own root in the next test.
  const all = registryVariants('sort-indicator').map(
    (v) =>
      Object.entries(v.changed)
        .map(([k, x]) => `${k}=${x}`)
        .join(',') || 'defaults',
  );
  expect(matchRegistry('sort-indicator', (p) => <SortIndicator {...p} />, { skip: all })).toEqual(
    [],
  );
});

test('every variant matches the registry arrow inside its demo header, root and inner markup', () => {
  for (const v of registryVariants('sort-indicator')) {
    const want = own(v.html);
    const got = renderToStaticMarkup(<SortIndicator {...v.changed} />);
    expect(rootOf(got)).toEqual(rootOf(want));
    expect(want.slice(0, got.length)).toBe(got);
  }
});
