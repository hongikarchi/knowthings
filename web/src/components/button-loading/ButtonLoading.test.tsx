import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { ButtonLoading } from './ButtonLoading';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui, data-busy-label, data-done-label: what UI.init reads to run the registry's button; here the state and
  // the labels are props.
  expect(
    matchRegistry(
      'button-loading',
      (p) => (
        <ButtonLoading busyLabel="저장 중" doneLabel="저장됨" {...p}>
          저장
        </ButtonLoading>
      ),
      { ignoreData: ['ui', 'busy-label', 'done-label'] },
    ),
  ).toEqual([]);
});

test('while it waits it is busy, named by its busy label, and always a plain button', () => {
  const html = renderToStaticMarkup(
    <ButtonLoading variant="danger" type="inline" state="loading" busyLabel="지우는 중">
      지우기
    </ButtonLoading>,
  );
  expect(html).toMatch(/^<button type="button"/);
  expect(html).toContain('data-variant="danger"');
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('aria-label="지우는 중"');
  expect(html).toContain('<span class="ui-spinner" data-size="s"></span>지우는 중');
});
