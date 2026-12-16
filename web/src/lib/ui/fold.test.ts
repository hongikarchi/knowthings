import { expect, test } from 'vitest';
import { stopAt } from './fold';

test('the stop at the end of a text is found, spaces after it aside', () => {
  expect(stopAt('옮겨야 합니다.')).toBe(7);
  expect(stopAt('옮겨야 합니다. ')).toBe(7);
  expect(stopAt('1.2m로 넓힙')).toBe(-1);
  expect(stopAt('될까요?')).toBe(-1);
  expect(stopAt(' ')).toBe(-1);
});
