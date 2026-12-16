import { expect, test } from 'vitest';
import { askedName, matching, putName } from './mention';

test('a name is asked for right after an @ that begins a word', () => {
  expect(askedName('@', 1)).toBe('');
  expect(askedName('확인해 주세요 @김설', 11)).toBe('김설');
  expect(askedName('a@b', 3)).toBeNull();
  expect(askedName('@김설계 ', 5)).toBeNull();
  expect(askedName('없음', 2)).toBeNull();
});

test('names that begin with what was typed come first', () => {
  const names = ['박이나', '이구조', '김설계'].map((name) => ({ name }));
  expect(matching(names, '이').map((n) => n.name)).toEqual(['이구조', '박이나']);
  expect(matching(names, '')).toHaveLength(3);
});

test('the chosen name takes the place of what was typed, with one space after it', () => {
  expect(putName('@김 봐 주세요', 2, '김설계')).toEqual({ text: '@김설계 봐 주세요', caret: 5 });
  expect(putName('안녕 @', 4, '이구조')).toEqual({ text: '안녕 @이구조 ', caret: 8 });
});
