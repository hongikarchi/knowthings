import { expect, test } from 'vitest';
import { createElement } from 'react';
import { matchRegistry, propName, registryVariants, rootOf } from './markup';

test('the root of a markup string is its tag, sorted classes and data attributes', () => {
  expect(
    rootOf('<button type="button" class="ui-b x" data-a="1" data-b="&quot;q&quot;">x</button>'),
  ).toEqual({
    tag: 'button',
    classes: ['ui-b', 'x'],
    data: { 'data-a': '1', 'data-b': '"q"' },
  });
});

test('a hyphenated catalogue key is a camelCase prop', () => {
  expect(propName('has-action')).toBe('hasAction');
});

test('a component that writes another attribute is reported', () => {
  expect(registryVariants('button').length).toBeGreaterThan(1);
  const wrong = matchRegistry('button', () => createElement('button', { className: 'ui-button' }));
  expect(wrong.some((p) => p.includes('data-variant'))).toBe(true);
});
