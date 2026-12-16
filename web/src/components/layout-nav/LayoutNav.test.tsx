import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { registryVariants, rootOf } from '../../lib/catalog/markup';
import { LayoutNav } from './LayoutNav';

/** The registry's page turn of that direction on its sample page (which has both), from its own root to its end. */
const own = (html: string, dir: string) => {
  const at = html.indexOf(`<button type="button" class="layout-nav" data-dir="${dir}"`);
  return html.slice(at, html.indexOf('</button>', at) + 9);
};
/** The words the sample furniture gives (src/lib/catalog/layout/sample.ts). */
const words = { back: '← 이전', next: '다음 쪽 →' } as const;
const sample = (p: { dir?: 'next' | 'back' }) => (
  <LayoutNav {...p}>{words[p.dir ?? 'next']}</LayoutNav>
);

test('every variant is the registry page turn of its direction, root and inner markup', () => {
  // `frame` and `mode` are written on the page, not the turn: it takes neither.
  for (const v of registryVariants('nav')) {
    const dir = (v.changed.dir as 'next' | 'back' | undefined) ?? 'next';
    const got = renderToStaticMarkup(sample({ dir }));
    expect(rootOf(got)).toEqual(rootOf(own(v.html, dir)));
    expect(got).toBe(own(v.html, dir));
  }
});
