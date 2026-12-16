import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { TextField } from './TextField';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('text-field', (p) => (
      <TextField {...p} label="이름" placeholder="도면 이름" helperText="도면 목록에 보이는 이름" />
    )),
  ).toEqual([]);
});

test('an error marks the input invalid and the help line as an error', () => {
  const html = renderToStaticMarkup(
    <TextField state="error" label="이름" helperText="특수 문자는 쓸 수 없습니다" />,
  );
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain('data-tone="error"');
  expect(html).toContain('class="ui-icon"');
});

test('className and handlers go to the input, not the label', () => {
  const html = renderToStaticMarkup(<TextField className="wide" name="title" />);
  expect(html).toMatch(
    /<label class="ui-text-field"[^>]*><input class="ui-input wide"[^>]*name="title"/,
  );
});
