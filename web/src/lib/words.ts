// How values of the contracts are said on screen, in both programs.
import type { AnswerStatus, DatePrecision, DocumentRef, FileCounts, Reason } from './reader-types';

export const reasonWords: Record<Reason, string> = {
  model: '3D 파일',
  photograph: '사진',
  render: '투시도 그림',
  duplicate: '같은 파일이 이미 있음',
  too_large: '파일이 너무 큼',
  error: '파일이 열리지 않음',
  no_reader: '읽을 수 없는 형식',
  empty: '글자가 없음',
};

export const statusWords: Record<AnswerStatus, string> = {
  answered: '답함',
  not_in_passages: '자료에 없음',
  no_match: '찾은 문서 없음',
  ai_late: '답이 늦음',
  ai_failed: '답을 못 씀',
};

export const number = (n: number): string => n.toLocaleString('ko-KR');

export function dateWords(date: string | null, precision: DatePrecision | null = 'day'): string {
  if (!date) return '날짜 모름';
  const [y, m] = date.split('-');
  if (precision === 'year') return `${y}년`;
  if (precision === 'month') return `${y}년 ${Number(m)}월`;
  return date;
}

/** A moment as the PC's own day and minute. */
export function timeWords(at: string): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${dayOf(at)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** The PC's own day of a moment, as YYYY-MM-DD. */
export function dayOf(at: string): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export const documentLine = (d: DocumentRef): string =>
  [d.project?.name, d.kind, dateWords(d.date, d.date_precision)].filter(Boolean).join(' · ');

export const notRead = (c: FileCounts): number => c.files - c.read;

/** The last folder names of a path, for a narrow place. */
export const folderOf = (path: string): string => path.split('\\').slice(0, -1).join(' › ');
