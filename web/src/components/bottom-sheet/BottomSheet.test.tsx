import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { BottomSheet, BottomSheetOption } from './BottomSheet';

const options = (
  <>
    <BottomSheetOption icon="link">링크 복사</BottomSheetOption>
    <BottomSheetOption icon="download">PDF로 내려받기</BottomSheetOption>
    <BottomSheetOption icon="mail">메일로 보내기</BottomSheetOption>
  </>
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws a still specimen in place; the live sheet is fixed over its scrim.
  expect(
    matchRegistry(
      'bottom-sheet',
      (p) => (
        <BottomSheet open title="공유" {...p}>
          {options}
        </BottomSheet>
      ),
      { ignoreData: ['static'] },
    ),
  ).toEqual([]);
});

test('the actions sheet holds the registry rows: handle, title and options', () => {
  const want = registryVariants('bottom-sheet')[0]!.html;
  const got = renderToStaticMarkup(
    <BottomSheet open title="공유">
      {options}
    </BottomSheet>,
  );
  const inner = (h: string) =>
    h
      .slice(h.indexOf('<span class="ui-bottom-sheet__handle">'), h.lastIndexOf('</div>'))
      .replace(/ id="[^"]*"/, '');
  expect(inner(got.slice(0, got.indexOf('<div class="ui-bottom-sheet__scrim"')))).toBe(inner(want));
});

test('closed it draws nothing; open it is a labelled dialog with the scrim after it', () => {
  expect(renderToStaticMarkup(<BottomSheet title="공유">{options}</BottomSheet>)).toBe('');
  const html = renderToStaticMarkup(
    <BottomSheet open type="content" title="공유 범위">
      링크를 아는 사람은 누구나 볼 수 있습니다.
    </BottomSheet>,
  );
  expect(html).toMatch(
    /role="dialog" aria-modal="true" aria-labelledby="([^"]+)"[^]*id="\1">공유 범위/,
  );
  expect(html).toContain('<p class="ui-bottom-sheet__text">링크를 아는 사람은');
  expect(html).toMatch(/<div class="ui-bottom-sheet__scrim" aria-hidden="true"><\/div>$/);
});
