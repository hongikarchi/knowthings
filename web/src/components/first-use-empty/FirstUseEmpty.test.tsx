import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Button } from '../button/Button';
import { FirstUseEmpty } from './FirstUseEmpty';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('first-use-empty', (p) => (
      <FirstUseEmpty {...p} action={<Button size="s">첫 도면 올리기</Button>}>
        아직 올린 도면이 없습니다
      </FirstUseEmpty>
    )),
  ).toEqual([]);
});

test("the line and the action are the caller's; with no action there is no action row, with no note no note", () => {
  const html = renderToStaticMarkup(<FirstUseEmpty>아직 없습니다</FirstUseEmpty>);
  expect(html).toContain('<p class="ui-empty-state__text">아직 없습니다</p>');
  expect(html).not.toContain('ui-empty-state__action');
  expect(html).not.toContain('ui-empty-state__note');
});

test('a note is a quiet line between the message and the action', () => {
  const html = renderToStaticMarkup(
    <FirstUseEmpty note="올리면 여기에 모입니다" action={<Button size="s">올리기</Button>}>
      아직 없습니다
    </FirstUseEmpty>,
  );
  expect(html).toContain(
    '<p class="ui-empty-state__text">아직 없습니다</p><p class="ui-empty-state__note">올리면 여기에 모입니다</p><div class="ui-empty-state__action">',
  );
});
