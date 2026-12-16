import { expect, test } from 'vitest';
import { archiveNote, spokenDay } from './words';

test('a day is said with its year only when it is not this year', () => {
  expect(spokenDay('2026-12-14', new Date(2026, 11, 16))).toBe('12월 14일');
  expect(spokenDay('2026-12-14', new Date(2027, 0, 3))).toBe('2026년 12월 14일');
});

test('while a new version is being copied the line says that', () => {
  const state = { readUpTo: '2026-12-14', copying: true, serverDown: false };
  expect(archiveNote(state)).toBe('새 자료를 받는 중');
  expect(archiveNote({ ...state, copying: false })).toContain('까지의 자료');
  expect(archiveNote({ ...state, readUpTo: null })).toBe('받은 자료 없음');
});
