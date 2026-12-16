import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { PhotoViewer } from './PhotoViewer';

const photo = <img src="" alt="남쪽 입면 사진" />;

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry(
      'photo-viewer',
      (p) => (
        <PhotoViewer open title="남쪽 입면.jpg" {...p}>
          {photo}
        </PhotoViewer>
      ),
      /* data-static: the registry draws a still specimen in place; data-ui wires its fit button (React keeps it as
         state). The live component is fixed over its scrim. */
      { ignoreData: ['static', 'ui'] },
    ),
  ).toEqual([]);
});

test('closed it draws nothing; open it is a named dialog with its head, photo, foot and scrim', () => {
  expect(renderToStaticMarkup(<PhotoViewer title="a.jpg">{photo}</PhotoViewer>)).toBe('');
  const html = renderToStaticMarkup(
    <PhotoViewer
      open
      title="a.jpg"
      caption="창 위치"
      uploader="김설계"
      time={<time dateTime="2026-12-14T09:20">12월 14일 09:20</time>}
      actions={<button type="button">내려받기</button>}
    >
      {photo}
    </PhotoViewer>,
  );
  expect(html).toMatch(
    /^<div[^>]*class="ui-photo-viewer ui-layer"[^>]*data-fit="contain"[^>]*role="dialog"/,
  );
  expect(html).toContain('aria-modal="true"');
  expect(html).toContain('>a.jpg</h2>');
  expect(html).toContain('aria-pressed="false"');
  expect(html).toContain('>실제 크기<');
  expect(html).toContain('>내려받기<');
  expect(html).toContain('aria-label="닫기"');
  expect(html).toContain('role="region" aria-label="사진, 창에 맞춤"');
  expect(html).toContain('<p class="ui-photo-viewer__caption">창 위치</p>');
  expect(html).toContain('aria-hidden="true">김</span><b>김설계</b>');
  expect(html).toMatch(/<div class="ui-photo-viewer__scrim" aria-hidden="true"><\/div>$/);
});

test('at actual size the fit button is pressed and the stage scrolls by keyboard', () => {
  const html = renderToStaticMarkup(
    <PhotoViewer open fit="actual" title="a.jpg">
      {photo}
    </PhotoViewer>,
  );
  expect(html).toContain('data-fit="actual"');
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain('>실제 크기<');
  expect(html).toContain('role="region" tabindex="0" aria-label="사진, 실제 크기"');
});
