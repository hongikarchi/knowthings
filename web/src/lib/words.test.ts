import { expect, test } from 'vitest';
import { archiveNote, documentWords, duration, folderOf, spokenDay } from './words';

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

test('the line breaks of a table cell are shown as line breaks', () => {
  expect(documentWords('| 1층<br>주차장 | 2층<br>회의실 |')).toBe('| 1층\n주차장 | 2층\n회의실 |');
  // a document that itself holds these letters has them escaped
  expect(documentWords('표시는 \\<br>로 적는다')).toBe('표시는 \\<br>로 적는다');
  expect(documentWords('표시는 &lt;br&gt;로 적는다')).toBe('표시는 <br>로 적는다');
});

test('a letter that is a sign of the table is shown as itself, once', () => {
  expect(documentWords('철물 &amp; 앵커 &lt; 3개')).toBe('철물 & 앵커 < 3개');
  expect(documentWords('가 \\| 나')).toBe('가 | 나');
  expect(documentWords('&amp;lt;')).toBe('&lt;');
});

test('a day is said with its year only when it is not this year', () => {
  expect(spokenDay('2026-12-14', new Date(2026, 11, 16))).toBe('12월 14일');
  expect(spokenDay('2026-12-14', new Date(2027, 0, 3))).toBe('2026년 12월 14일');
});

test('while a new version is being copied the line says that', () => {
  const state = { readUpTo: '2026-12-14', percent: 42, partial: false, serverDown: false };
  expect(archiveNote(state)).toBe('새 자료 받는 중 42%');
  expect(archiveNote({ ...state, partial: true })).toBe('자료 받는 중 42%');
  expect(archiveNote({ ...state, partial: true, serverDown: true })).toContain('네트워크');
  expect(archiveNote({ ...state, percent: null })).toContain('까지의 자료');
  expect(archiveNote({ ...state, readUpTo: null })).toBe('받은 자료 없음');
  expect(archiveNote({ ...state, percent: null, serverDown: true })).toBe(
    '사무실 네트워크 연결 필요',
  );
});
