import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Modal } from './Modal';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws a still specimen in place; the live component is fixed over its scrim.
  expect(
    matchRegistry(
      'modal',
      (p) => (
        <Modal open header="새 도면" {...p}>
          이름
        </Modal>
      ),
      { ignoreData: ['static'] },
    ),
  ).toEqual([]);
});

test('closed it draws nothing; open it draws the head, the body, the foot and the scrim after the dialog', () => {
  expect(renderToStaticMarkup(<Modal header="새 도면">이름</Modal>)).toBe('');
  const html = renderToStaticMarkup(
    <Modal open size="l" header="새 도면" footer={<button type="button">만들기</button>}>
      이름
    </Modal>,
  );
  expect(html).toMatch(/^<div[^>]*class="ui-modal ui-layer"[^>]*data-size="l"[^>]*role="dialog"/);
  expect(html).toContain('<h2 id=');
  expect(html).toContain('aria-label="닫기"');
  expect(html).toContain('<footer class="ui-modal__foot">');
  expect(html).toMatch(/<div class="ui-modal__scrim" aria-hidden="true"><\/div>$/);
});
