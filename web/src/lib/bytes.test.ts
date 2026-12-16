import { expect, test } from 'vitest';
import { byteLength, cutBytes } from './bytes';

test('a Korean text is cut at its byte offsets, not at its letters', () => {
  const text = '설계비는 4,800만 원이다.';
  const start = byteLength('설계비는 ');
  expect(cutBytes(text, start, byteLength('4,800만 원'))).toEqual([
    '설계비는 ',
    '4,800만 원',
    '이다.',
  ]);
});
