import { expect, test } from 'vitest';
import { archiveNote, duration, folderOf, spokenDay } from './words';

test('long estimates use whole days and hours', () => {
  expect(duration(61)).toBe('2분');
  expect(duration(4500)).toBe('1시간 15분');
  expect(duration(86400)).toBe('1일');
  expect(duration(51 * 3600)).toBe('2일 3시간');
});

test('database paths and Windows paths show the same folder', () => {
  expect(folderOf('가나다/회의/기록.txt')).toBe('가나다 › 회의');
  expect(folderOf('가나다\\회의\\기록.txt')).toBe('가나다 › 회의');
});

test('a day is said with its year only when it is not this year', () => {
  expect(spokenDay('2026-12-14', new Date(2026, 11, 16))).toBe('12월 14일');
  expect(spokenDay('2026-12-14', new Date(2027, 0, 3))).toBe('2026년 12월 14일');
});

test('while a new version is being copied the line says that', () => {
  const state = { readUpTo: '2026-12-14', copying: true, serverDown: false };
  expect(archiveNote(state)).toBe('새 자료를 받는 중');
  expect(archiveNote({ ...state, copying: false })).toContain('까지의 자료');
  expect(archiveNote({ ...state, readUpTo: null })).toBe('받은 자료 없음');
  expect(archiveNote({ ...state, copying: false, serverDown: true })).toBe(
    '사무실 네트워크 연결 필요',
  );
});
