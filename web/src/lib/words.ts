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
  answered: '답했습니다.',
  not_in_passages: '자료에서 답을 찾지 못했습니다.',
  no_match: '맞는 문서를 찾지 못했습니다.',
  ai_late: '30초 안에 답이 나오지 않아 멈췄습니다.',
  ai_failed: '답을 쓰지 못했습니다.',
};

/** What is said under the sentences of an answer that ended before it was complete. */
export const cutWords: Partial<Record<AnswerStatus, string>> = {
  ai_late: '30초 안에 답을 다 쓰지 못해 여기서 멈췄습니다.',
  ai_failed: '답을 쓰다가 여기서 멈췄습니다.',
};

/** What the extractor writes in a table cell for a line break and for a letter that is a sign of the table. */
const meant: Record<string, string> = {
  '<br>': '\n',
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '\\|': '|',
};
export const signs = /(?<!\\)<br>|&(?:lt|gt|amp);|\\\|/g;

/** Text taken from a document, as it is shown. Only for the screen; places in a document and quotes count on the text
    as it is. */
export const documentWords = (text: string): string => text.replace(signs, (sign) => meant[sign]!);

export const number = (n: number): string => n.toLocaleString('ko-KR');

export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds}초`;
  if (seconds < 3600) return `${Math.ceil(seconds / 60)}분`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 1440)
    return [`${Math.floor(minutes / 60)}시간`, minutes % 60 && `${minutes % 60}분`]
      .filter(Boolean)
      .join(' ');
  const hours = Math.ceil(seconds / 3600);
  const days = Math.floor(hours / 24);
  return [days && `${days}일`, hours % 24 && `${hours % 24}시간`].filter(Boolean).join(' ');
}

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
export const folderOf = (path: string): string => path.split(/[\\/]/).slice(0, -1).join(' › ');

/** A day as it is said: with its year only when that is not this year. */
export function spokenDay(date: string, now = new Date()): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${y === now.getFullYear() ? '' : `${y}년 `}${m}월 ${d}일`;
}

export const archiveDate = (readUpTo: string) => `${spokenDay(readUpTo)}까지의 자료`;

/** The line that says how the archive's data on this PC stands. */
export function archiveNote(state: {
  readUpTo: string | null;
  /** How much has arrived, while data arrives. */
  percent: number | null;
  /** The first data is not complete yet. */
  partial: boolean;
  serverDown: boolean;
}): string {
  if (!state.readUpTo) return '받은 자료 없음';
  if (state.percent !== null && !(state.partial && state.serverDown))
    return `${state.partial ? '자료' : '새 자료'} 받는 중 ${state.percent}%`;
  if (state.serverDown) return '사무실 네트워크 연결 필요';
  return archiveDate(state.readUpTo);
}
