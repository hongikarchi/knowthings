import { expect, test } from 'vitest';
import {
  groupNumber,
  pastComma,
  places,
  plainNumber,
  rangeError,
  refusal,
  settleNumber,
  showNumber,
  tidyNumber,
} from './number-text';

test('any number is grouped by threes in its whole part only', () => {
  expect(groupNumber(12480)).toBe('12,480');
  expect(groupNumber(1234.5678)).toBe('1,234.5678');
  expect(groupNumber(-1500)).toBe('-1,500');
  expect(groupNumber(54)).toBe('54');
});

test('digits are grouped by threes and the caret stays after the same digit', () => {
  expect(tidyNumber('1234567', 7, 0, '')).toEqual({ text: '1,234,567', caret: 9, refused: '' });
  expect(tidyNumber('12,9480', 4, 0, '12,480')).toEqual({ text: '129,480', caret: 3, refused: '' });
  expect(tidyNumber('012,480', 1, 0, '12,480')).toEqual({ text: '12,480', caret: 0, refused: '' });
  expect(tidyNumber('１２３', 3, 0, '')).toEqual({ text: '123', caret: 3, refused: '' });
});

test('an entry that is not a whole number is refused and the text stays', () => {
  expect(tidyNumber('12,4x80', 5, 0, '12,480')).toEqual({
    text: '12,480',
    caret: 4,
    refused: '숫자만 쓸 수 있습니다',
  });
  expect(refusal('12.5', 0)).toBe('정수만 쓸 수 있습니다');
  expect(refusal('-5', 0)).toBe('0보다 작을 수 없습니다');
  expect(refusal('-5', -100)).toBe('');
  expect(tidyNumber('-1000', 5, -5000, '').text).toBe('-1,000');
});

test('limits, the plain number and the comma keys', () => {
  expect(rangeError('1,250,000', 0, 1000000)).toBe('1,000,000보다 클 수 없습니다');
  expect(rangeError('-200', -100, 0)).toBe('-100보다 작을 수 없습니다');
  expect(rangeError('', 0, 10)).toBe('');
  expect(plainNumber('12,480')).toBe(12480);
  expect(plainNumber('-')).toBeNull();
  expect(showNumber(12480.7)).toBe('12,480');
  expect(showNumber(1e21)).toBe('1,000,000,000,000,000,000,000');
  expect(pastComma('12,480', 2, 'Delete')).toBe(3);
  expect(pastComma('12,480', 3, 'Backspace')).toBe(2);
  expect(pastComma('12,480', 4, 'Backspace')).toBeNull();
});

test('decimals are taken up to the number of places the field allows', () => {
  expect(tidyNumber('12480.25', 8, 0, '', 2)).toEqual({ text: '12,480.25', caret: 9, refused: '' });
  expect(tidyNumber('4.5', 3, 0, '', 1)).toEqual({ text: '4.5', caret: 3, refused: '' });
  expect(tidyNumber('.', 1, 0, '', 1)).toEqual({ text: '0.', caret: 2, refused: '' });
  expect(tidyNumber('.5', 2, 0, '', 1)).toEqual({ text: '0.5', caret: 3, refused: '' });
  expect(tidyNumber('1234.5678', 9, 0, '', 4).text).toBe('1,234.5678');
  expect(refusal('12.5', 0)).toBe('정수만 쓸 수 있습니다');
  expect(refusal('12.55', 0, 1)).toBe('소수점 아래 1자리까지 쓸 수 있습니다');
  expect(refusal('1.2.3', 0, 2)).toBe('소수점은 하나만 쓸 수 있습니다');
  expect(plainNumber('12,480.25')).toBe(12480.25);
  expect(showNumber(12480.256, 2)).toBe('12,480.26');
  expect(showNumber(4.5, 2)).toBe('4.5');
  expect(settleNumber('12.')).toBe('12');
  expect(settleNumber('-')).toBe('');
});

test('both minus signs are taken when the minimum is below zero, and shown as -', () => {
  expect(tidyNumber('−1250', 5, -5000, '').text).toBe('-1,250');
  expect(tidyNumber('-1250', 5, -5000, '').text).toBe('-1,250');
  expect(tidyNumber('−4.5', 4, -10, '', 1).text).toBe('-4.5');
  expect(plainNumber('−1,250.5')).toBe(-1250.5);
  expect(refusal('−5', 0)).toBe('0보다 작을 수 없습니다');
  expect(refusal('12−3', -100)).toBe('숫자만 쓸 수 있습니다');
});

test('the full-width point, no -0, and places kept between 0 and 20', () => {
  expect(tidyNumber('１２．５', 4, 0, '', 1).text).toBe('12.5');
  expect(showNumber(-0.001, 2)).toBe('0');
  expect(showNumber(-0.4)).toBe('0');
  expect(settleNumber('-0.')).toBe('0');
  expect(settleNumber('-0.5')).toBe('-0.5');
  expect(places(-1)).toBe(0);
  expect(places(101)).toBe(20);
  expect(places('2')).toBe(2);
  expect(showNumber(4.5, -1)).toBe('4');
});
