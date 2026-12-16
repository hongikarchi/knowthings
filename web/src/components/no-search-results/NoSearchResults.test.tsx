import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Button } from '../button/Button';
import { NoSearchResults } from './NoSearchResults';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('no-search-results', (p) => (
      <NoSearchResults
        {...p}
        query="입면 상세"
        action={
          <Button variant="secondary" size="s">
            검색어 지우기
          </Button>
        }
      >
        결과가 없습니다
      </NoSearchResults>
    )),
  ).toEqual([]);
});

test('the words searched for come back in quotes before the line', () => {
  const html = renderToStaticMarkup(
    <NoSearchResults query="입면">결과가 없습니다</NoSearchResults>,
  );
  expect(html).toContain('<p class="ui-empty-state__text"><b>‘입면’</b> 결과가 없습니다</p>');
});

test('a note is a quiet line between the message and the action; without one there is none', () => {
  const html = renderToStaticMarkup(
    <NoSearchResults
      query="입면"
      note="다른 낱말로 찾아 보세요"
      action={<Button size="s">지우기</Button>}
    >
      결과가 없습니다
    </NoSearchResults>,
  );
  expect(html).toContain(
    '결과가 없습니다</p><p class="ui-empty-state__note">다른 낱말로 찾아 보세요</p><div class="ui-empty-state__action">',
  );
  expect(
    renderToStaticMarkup(<NoSearchResults query="입면">결과가 없습니다</NoSearchResults>),
  ).not.toContain('ui-empty-state__note');
});
