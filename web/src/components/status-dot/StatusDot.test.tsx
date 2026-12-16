import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { StatusDot } from './StatusDot';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('status-dot', (p) => <StatusDot {...p}>동기화됨</StatusDot>)).toEqual([]);
});

test('the dot is drawn before the word and hidden from a screen reader', () => {
  expect(renderToStaticMarkup(<StatusDot tone="danger">끊김</StatusDot>)).toBe(
    '<span class="ui-status-dot" data-tone="danger"><i aria-hidden="true"></i>끊김</span>',
  );
});
