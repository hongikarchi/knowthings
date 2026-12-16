import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants, rootOf } from '../../lib/catalog/markup';
import { ProgressiveImage } from './ProgressiveImage';

const sample = (p: Record<string, any>) => (
  <ProgressiveImage src="site.jpg" placeholderSrc="site-low.jpg" alt="배치 그림" {...p} />
);
/** React's server render puts a `<link rel="preload">` for each image before the markup; the picture starts after. */
const own = (h: string) => h.replace(/^(<link [^>]*\/>)+/, '');
const labels = registryVariants('progressive-image').map(
  (v) =>
    Object.entries(v.changed)
      .map(([k, x]) => `${k}=${x}`)
      .join(',') || 'defaults',
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The preload links come first in the server markup, so matchRegistry would read a link as the root; every
  // variant is compared from the picture's own root in the next test.
  expect(matchRegistry('progressive-image', sample, { skip: labels })).toEqual([]);
});

test('every variant is the registry picture: root, name and the two layers', () => {
  // The registry draws a demo picture (svg.demo-loading-photo) in both layers; the component puts the caller's
  // images there. Everything else is compared as it is.
  const layers = (h: string) =>
    h.replace(
      /(<span class="ui-progressive-image__(?:low|full)" aria-hidden="true">).*?<\/span>/g,
      '$1</span>',
    );
  for (const v of registryVariants('progressive-image')) {
    const got = own(renderToStaticMarkup(sample(v.changed)));
    expect(rootOf(got)).toEqual(rootOf(v.html));
    expect(normalizeMarkup(layers(got))).toBe(normalizeMarkup(layers(v.html)));
  }
});

test('the images inside are hidden; the root is named by alt', () => {
  const html = own(renderToStaticMarkup(sample({})));
  expect(html).toContain('aria-label="배치 그림, 받는 중"');
  expect(html).toContain('<img src="site-low.jpg" alt=""/>');
  expect(html).toContain('<img src="site.jpg" alt=""/>');
});
