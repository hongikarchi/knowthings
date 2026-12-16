import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { SearchBar } from './SearchBar';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui is the hook of UI.init; the clear button and the typed text are React state here.
  expect(
    matchRegistry('search-bar', (p) => <SearchBar {...p} placeholder="도면 찾기" />, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test('the clear button shows only when something is typed, and the count is a slot', () => {
  const empty = renderToStaticMarkup(<SearchBar placeholder="도면 찾기" />);
  expect(empty).toMatch(/class="ui-search-bar__clear"[^>]*hidden=""/);
  const typed = renderToStaticMarkup(
    <SearchBar placeholder="도면 찾기" defaultValue="평면" resultCount="2건" />,
  );
  expect(typed).not.toMatch(/class="ui-search-bar__clear"[^>]*hidden=""/);
  expect(typed).toContain('<output class="ui-search-bar__count">2건</output>');
});
