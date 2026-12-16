import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { StickyHeader } from './StickyHeader';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui: the registry's scroll watch is wired by UI.init; here it is React state (ADR-005, "Behaviour").
  expect(
    matchRegistry('sticky-header', (p) => <StickyHeader {...p}>도면 목록</StickyHeader>, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test('the title comes first, then the tools; before any scroll the header has no line', () => {
  const html = renderToStaticMarkup(
    <StickyHeader action={<button type="button">찾기</button>}>도면 목록</StickyHeader>,
  );
  expect(html).toBe(
    '<header class="ui-sticky-header" data-scrolled="false"><b class="ui-sticky-header__title">도면 목록</b><button type="button">찾기</button></header>',
  );
});
