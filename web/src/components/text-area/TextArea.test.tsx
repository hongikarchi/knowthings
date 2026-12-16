import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { TextArea } from './TextArea';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="char-count" is the hook of UI.init; the count is React state here (ADR-005, "Behaviour").
  expect(
    matchRegistry(
      'text-area',
      (p) => <TextArea {...p} label="메모" maxLength={60} placeholder="전할 말" />,
      { ignoreData: ['ui'] },
    ),
  ).toEqual([]);
});

test('the count follows what is typed against maxLength', () => {
  const html = renderToStaticMarkup(
    <TextArea label="메모" maxLength={10} defaultValue="단면은 내일" />,
  );
  expect(html).toContain('<span class="ui-text-area__count" data-over="false">6 / 10</span>');
  expect(renderToStaticMarkup(<TextArea maxLength={3} value="평면도" readOnly />)).toContain(
    'data-over="true">3 / 3<',
  );
  expect(renderToStaticMarkup(<TextArea />)).not.toContain('ui-text-area__count');
});

test('an error marks the textarea invalid and the help line as an error; className goes to the textarea', () => {
  const html = renderToStaticMarkup(
    <TextArea state="error" className="wide" helperText="너무 짧습니다" />,
  );
  expect(html).toMatch(/<textarea class="ui-input wide"[^>]*aria-invalid="true"/);
  expect(html).toContain('<span class="ui-help" data-tone="error">너무 짧습니다</span>');
});
