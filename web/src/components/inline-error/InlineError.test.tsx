import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { InlineError } from './InlineError';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('inline-error', (p) => <InlineError {...p}>주소에 @가 빠졌습니다</InlineError>),
  ).toEqual([]);
});

test('an error carries its small sign; a hint has none', () => {
  expect(renderToStaticMarkup(<InlineError>틀림</InlineError>)).toContain('data-size="s"');
  expect(renderToStaticMarkup(<InlineError type="hint">도움말</InlineError>)).not.toContain(
    'ui-icon',
  );
});
