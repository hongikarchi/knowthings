import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants, rootOf } from '../../lib/catalog/markup';
import { LayoutGrid, LayoutSlot } from './LayoutGrid';

const places: [string, string, string][] = [
  ['a', '1 / 5', '1 / 4'],
  ['b', '5 / 9', '1 / 4'],
  ['c', '9 / 13', '1 / 4'],
  ['d', '1 / 7', '4 / 7'],
  ['e', '7 / 13', '4 / 7'],
];
const sample = (p: Record<string, any>) => (
  <LayoutGrid {...p}>
    {places.map(([n, c, r]) => (
      <LayoutSlot key={n} name={n} cols={c} rows={r} />
    ))}
  </LayoutGrid>
);
/** The opening tags of the grid and of its slots, which hold the registry's pictures. */
const tags = (html: string) =>
  normalizeMarkup(html.slice(html.indexOf('<div class="layout-grid"')))
    .match(/<div class="layout-(grid|slot)"[^>]*>/g)!
    // the registry ends a slot's style with `;`, React does not
    .map((t) => t.replace(/;"/, '"'));

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws the grid on a specimen page (div.layout-stage > section.layout-page), so its root is that
  // stage; every variant is compared from the grid's own root in the next test.
  const all = registryVariants('grid').map(
    (v) =>
      Object.entries(v.changed)
        .map(([k, x]) => `${k}=${x}`)
        .join(',') || 'defaults',
  );
  expect(matchRegistry('grid', sample, { skip: all })).toEqual([]);
});

test('every variant is the registry grid and its slots, by their own tags', () => {
  // `frame` and `mode` are written on the page, not the grid: the grid is the same in each, and takes neither. The
  // slots' content (the registry's grey picture places) is the caller's.
  for (const v of registryVariants('grid')) {
    const got = renderToStaticMarkup(sample({}));
    const want = v.html.slice(v.html.indexOf('<div class="layout-grid"'));
    expect(rootOf(got)).toEqual(rootOf(want));
    expect(tags(got)).toEqual(tags(v.html));
  }
});

test('a slot left without lines takes the whole grid; another column count is the grid style', () => {
  expect(renderToStaticMarkup(<LayoutSlot name="all" />)).toBe(
    '<div class="layout-slot" data-slot="all" style="--_col:1 / -1;--_row:1 / -1"></div>',
  );
  expect(renderToStaticMarkup(<LayoutGrid columns={10} />)).toBe(
    '<div class="layout-grid" style="--_cols:10"></div>',
  );
});
