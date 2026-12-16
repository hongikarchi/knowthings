import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, rootOf } from '../../lib/catalog/markup';
import { LayoutHeader } from './LayoutHeader';

const sample = () => <LayoutHeader title="쪽 제목" lead="제목 아래 한 줄: 이 쪽이 말하는 것" />;
/** The registry's title block on its specimen page, from its own root to its end. */
const own = (html: string) => {
  const at = html.indexOf('<header class="layout-header"');
  return html.slice(at, html.indexOf('</header>', at) + 9);
};

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws the title block on a specimen page (div.layout-stage > section.layout-page), so its root is
  // that stage; every variant is compared from the block's own root in the next test.
  const all = registryVariants('header').map(
    (v) =>
      Object.entries(v.changed)
        .map(([k, x]) => `${k}=${x}`)
        .join(',') || 'defaults',
  );
  expect(matchRegistry('header', sample, { skip: all })).toEqual([]);
});

test('every variant is the registry title block, root and inner markup', () => {
  // `frame` and `mode` are written on the page, not the block: the block is the same in each, and takes neither.
  for (const v of registryVariants('header')) {
    const got = renderToStaticMarkup(sample());
    expect(rootOf(got)).toEqual(rootOf(own(v.html)));
    expect(got).toBe(own(v.html));
  }
});

test('without a lead there is only the title', () => {
  expect(renderToStaticMarkup(<LayoutHeader title="표지" />)).toBe(
    '<header class="layout-header"><h1 class="layout-title" data-slot="title">표지</h1></header>',
  );
});
