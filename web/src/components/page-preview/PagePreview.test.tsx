import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { PagePreview } from './PagePreview';

const page = <img src="" alt="계약서 첫 쪽" />;

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('page-preview', (p) => (
      <PagePreview name="계약서.pdf" pages={3} {...p}>
        {page}
      </PagePreview>
    )),
  ).toEqual([]);
});

test('a button named after the file, with the page, its name and pages; the viewer stays closed', () => {
  const html = renderToStaticMarkup(
    <PagePreview name="a.pdf" pages={3}>
      {page}
    </PagePreview>,
  );
  expect(html).toMatch(/^<button type="button" class="ui-page-preview"/);
  expect(html).toContain('aria-haspopup="dialog" aria-label="a.pdf, 3쪽, 크게 보기"');
  expect(html).toContain('<span class="ui-page-preview__page"><img alt="계약서 첫 쪽"/></span>');
  expect(html).toContain('<span class="ui-page-preview__name">a.pdf</span>');
  expect(html).toContain('<span class="ui-page-preview__pages">3쪽</span>');
  expect(html).not.toContain('ui-photo-viewer');
});

test('the thumbnail drops the name line, and another paper sets its own proportion', () => {
  const small = renderToStaticMarkup(<PagePreview name="a.pdf" size="s" />);
  expect(small).not.toContain('ui-page-preview__meta');
  expect(small).toContain('aria-label="a.pdf, 크게 보기"');
  const letter = renderToStaticMarkup(<PagePreview name="a.pdf" ratio="216 / 279" />);
  expect(letter).toContain('style="--_ratio:216 / 279"');
  expect(letter).toContain('data-orient="portrait"');
  const wide = renderToStaticMarkup(<PagePreview name="a.pdf" ratio="16 / 9" />);
  expect(wide).toContain('data-orient="landscape"');
  const tall = renderToStaticMarkup(<PagePreview name="a.pdf" orient="landscape" ratio="1 / 2" />);
  expect(tall).toContain('data-orient="portrait"');
});
