import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { registryVariants, rootOf } from '../../lib/catalog/markup';
import { LayoutPageNumber } from './LayoutPageNumber';

/** The registry's page number on its sample page, from its own root to its end. */
const own = (html: string) => {
  const at = html.indexOf('<div class="layout-page-number"');
  return html.slice(at, html.indexOf('</div>', at) + 6);
};
const sample = () => <LayoutPageNumber>5/9</LayoutPageNumber>;

test('every variant is the registry page number, root and inner markup', () => {
  // `mode` is written on the page, not the number: the number is the same in each, and takes no `mode`.
  for (const v of registryVariants('page-number')) {
    const got = renderToStaticMarkup(sample());
    expect(rootOf(got)).toEqual(rootOf(own(v.html)));
    expect(got).toBe(own(v.html));
  }
});
