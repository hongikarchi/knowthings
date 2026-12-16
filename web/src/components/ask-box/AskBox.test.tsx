import { expect, test } from 'vitest';
import { sends } from './AskBox';

test('Enter sends, but not with Shift and not while a Korean letter is being typed', () => {
  expect(sends({ key: 'Enter', shiftKey: false, isComposing: false })).toBe(true);
  expect(sends({ key: 'Enter', shiftKey: true, isComposing: false })).toBe(false);
  expect(sends({ key: 'Enter', shiftKey: false, isComposing: true })).toBe(false);
});
