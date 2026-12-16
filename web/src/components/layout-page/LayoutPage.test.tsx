import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants, rootOf } from '../../lib/catalog/markup';
import { LayoutBrand } from '../layout-brand/LayoutBrand';
import { LayoutHeader } from '../layout-header/LayoutHeader';
import { LayoutNav } from '../layout-nav/LayoutNav';
import { LayoutPageNumber } from '../layout-page-number/LayoutPageNumber';
import { LayoutSteps } from '../layout-steps/LayoutSteps';
import { LayoutPage } from './LayoutPage';

const title = '쪽 제목';
const lead = '제목 아래 한 줄: 이 쪽이 말하는 것';
/** The registry draws its page with the catalogue's sample furniture (src/lib/catalog/layout/sample.ts); the marks'
    files are read from its markup. */
const mark = (which: string) =>
  new RegExp(`class="layout-brand__${which}" src="([^"]+)"`).exec(
    registryVariants('page')[0]!.html,
  )![1]!;
const furniture = {
  brand: (
    <LayoutBrand ink={mark('ink')} white={mark('white')} inset={0.117} aria-label="사무소 마크" />
  ),
  steps: (
    <LayoutSteps
      groups={[
        { name: '첫째 묶음', pages: ['쪽 1', '쪽 2', '쪽 3'] },
        { name: '둘째 묶음', pages: ['쪽 4', '쪽 5', '쪽 6', '쪽 7'] },
        { name: '셋째 묶음', pages: ['쪽 8', '쪽 9'] },
      ]}
      at={[1, 1]}
    />
  ),
  pageNumber: <LayoutPageNumber>5/9</LayoutPageNumber>,
  back: <LayoutNav dir="back">← 이전</LayoutNav>,
  next: <LayoutNav>다음 쪽 →</LayoutNav>,
};
const BODY = '<!--body-->';
const sample = (p: Record<string, any>, with_ = furniture) => (
  <LayoutPage {...p} {...with_} header={<LayoutHeader title={title} lead={lead} />}>
    본문
  </LayoutPage>
);
/** The page from its own root, its content (the catalogue's sample grid, the caller's) put aside, and React's preload
    links for the marks dropped. */
const section = (html: string) => {
  const page = html.slice(html.indexOf('<section'), html.lastIndexOf('</section>') + 10);
  const open = '<div class="layout-body">';
  const at = page.indexOf(open) + open.length;
  const after = page
    .slice(at)
    .search(/<\/div><\/div>(<div class="layout-page-number"|<button|<\/section>)/);
  return page.slice(0, at) + BODY + page.slice(at + after).replace(/<link[^>]*>/g, '');
};

test('the root is the stage, as the registry draws the page', () => {
  // without the mark, whose pictures React announces with preload links ahead of the markup
  expect(matchRegistry('page', (p) => sample(p, { ...furniture, brand: <></> }))).toEqual([]);
});

test('every variant is the registry page: its frame and mode, the furniture in its places, the title block', () => {
  for (const v of registryVariants('page')) {
    const got = section(renderToStaticMarkup(sample(v.changed)));
    // template-specimen and data-template name the passing template the catalogue draws its sample with; a React
    // page is no template.
    const want = section(v.html)
      .replace(' template-specimen', '')
      .replace(/ data-template="[^"]*"/, '');
    expect(normalizeMarkup(got)).toBe(normalizeMarkup(want));
  }
});

test('a bleed picture goes behind the page; className and the rest go to the stage', () => {
  const html = renderToStaticMarkup(
    <LayoutPage className="cover" bleed={<div className="shade" />} frame="wide" mode="dark" />,
  );
  expect(html).toBe(
    '<div class="layout-stage cover"><section class="layout-page" data-frame="wide" data-mode="dark">' +
      '<div class="layout-bleed"><div class="shade"></div></div>' +
      '<div class="layout-main"><div class="layout-body"></div></div></section></div>',
  );
});

test('a 16:9 page of a document takes the deeper side margin', () => {
  expect(renderToStaticMarkup(<LayoutPage frame="wide" inset="document" />)).toContain(
    '<section class="layout-page" data-frame="wide" data-mode="light" data-inset="document">',
  );
});
