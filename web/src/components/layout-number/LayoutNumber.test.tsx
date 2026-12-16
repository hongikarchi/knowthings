import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, rootOf } from '../../lib/catalog/markup';
import { LayoutNumber } from './LayoutNumber';

const sample = (p: Record<string, any>) => (
  <LayoutNumber note="숫자가 무엇인지 한 줄" {...p}>
    1,280
  </LayoutNumber>
);
/** The registry's number inside its specimen page, from its own root to its end. */
const own = (html: string) => {
  const at = html.indexOf('<div class="layout-number"');
  return html.slice(at, html.indexOf('</div>', at) + 6);
};

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws the number on a specimen page (div.layout-stage > section.layout-page), so its root is that
  // stage; every variant is compared from the number's own root in the next test.
  const all = registryVariants('number').map(
    (v) =>
      Object.entries(v.changed)
        .map(([k, x]) => `${k}=${x}`)
        .join(',') || 'defaults',
  );
  expect(matchRegistry('number', sample, { skip: all })).toEqual([]);
});

test('every variant is the registry number, root and inner markup', () => {
  // `frame` and `mode` are written on the page, not the number: the number is the same in each, and takes neither.
  for (const v of registryVariants('number')) {
    const got = renderToStaticMarkup(sample({}));
    expect(rootOf(got)).toEqual(rootOf(own(v.html)));
    expect(got).toBe(own(v.html));
  }
});
