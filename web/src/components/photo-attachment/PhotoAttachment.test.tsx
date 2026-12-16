import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { PhotoAttachment } from './PhotoAttachment';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry(
      'photo-attachment',
      (p) => (
        <PhotoAttachment name="남쪽 입면.jpg" fileSize="1.8MB" progress={45} {...p}>
          <img src="" alt="" />
        </PhotoAttachment>
      ),
      /* data-ui wires the registry's remove and retry (React takes onRemove and onRetry); data-file-size is the
         size the registry's sample shows when it has climbed */
      { ignoreData: ['ui', 'file-size'] },
    ),
  ).toEqual([]);
});

test('each state shows its line, and the buttons and field are named after the file', () => {
  const at = (state: 'done' | 'uploading' | 'failed') =>
    renderToStaticMarkup(
      <PhotoAttachment name="a.jpg" fileSize="1.8MB" progress={45} state={state} />,
    );
  expect(at('done')).toContain('>1.8MB<');
  expect(at('uploading')).toContain('class="ui-progress-bar"');
  expect(at('uploading')).toContain('45%');
  expect(at('failed')).toContain('올리지 못했습니다');
  expect(at('failed')).toContain('aria-label="a.jpg 다시 올리기"');
  expect(at('failed')).toContain('role="status">올리지 못했습니다<');
  expect(at('done')).toContain('aria-label="a.jpg 빼기"');
  expect(at('done')).toContain('aria-label="a.jpg 설명"');
});

test('the caption state follows the caption written, unless set for a picture', () => {
  expect(renderToStaticMarkup(<PhotoAttachment name="a.jpg" captionContent="창" />)).toContain(
    'data-caption="filled"',
  );
  expect(renderToStaticMarkup(<PhotoAttachment name="a.jpg" />)).toContain('data-caption="empty"');
});
