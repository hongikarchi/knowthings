/* days.ts: the days of the calendars (topics/date.ts and the React components beside them). Days are `YYYY-MM-DD`,
   months `YYYY-MM`, in the local time of the reader; a week starts on Sunday. No DOM. */

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export const pad = (n: number | string): string => String(n).padStart(2, '0');
export const iso = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A day, or the first day of a month, as a Date. */
export const parseDay = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y!, m! - 1, d || 1);
};
export const addDays = (s: string, n: number): string => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const addMonths = (month: string, n: number): string => {
  const d = parseDay(month);
  d.setMonth(d.getMonth() + n);
  return iso(d).slice(0, 7);
};
/** The same day of another month, or that month's last day when it is shorter. */
export const sameDay = (s: string, months: number): string => {
  const month = addMonths(s.slice(0, 7), months);
  const last = parseDay(addMonths(month, 1));
  last.setDate(0);
  return `${month}-${pad(Math.min(parseDay(s).getDate(), last.getDate()))}`;
};
/** 12월 14일 (월) */
export const longDay = (s: string): string => {
  const d = parseDay(s);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
};
/** 2026년 12월 */
export const monthTitle = (month: string): string => {
  const d = parseDay(month);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
};
/** The days a month's grid shows: whole weeks, four to six of them, the first and the last filled from the months
    beside it. */
export const monthDays = (month: string): string[] => {
  const first = parseDay(month);
  const y = first.getFullYear(),
    m = first.getMonth();
  const weeks = Math.ceil((first.getDay() + new Date(y, m + 1, 0).getDate()) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => iso(new Date(y, m, 1 - first.getDay() + i)));
};

/** What a day of the month view holds: the names of its dated things, and how many pieces of work are due on it or are
    past it and still open. */
export interface DayEntry {
  names?: string[];
  due?: number;
  late?: number;
}
/** The names a cell shows before it says how many more there are. */
export const NAMES_SHOWN = 2;
/** A day in words, as a screen reader hears its cell: the date, 오늘, every name (the ones the cell leaves out too), then
    the counts. */
export const dayWords = (
  s: string,
  entry: DayEntry = {},
  o: { today?: string; lateWord?: string; dueWord?: string } = {},
): string =>
  [
    longDay(s),
    s === o.today && '오늘',
    ...(entry.names ?? []),
    entry.late && `${o.lateWord ?? '지연'} ${entry.late}건`,
    entry.due && `${o.dueWord ?? '마감'} ${entry.due}건`,
  ]
    .filter(Boolean)
    .join(', ');
/** Where a key moves from a day: the arrows a day or a week, Home and End to the ends of the week, Page Up and Page
    Down a month. Null for any other key. */
export const dayKey = (s: string, key: string): string | null => {
  const at = parseDay(s).getDay();
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
    Home: -at,
    End: 6 - at,
  };
  if (key in steps) return addDays(s, steps[key]!);
  return key === 'PageUp' ? sameDay(s, -1) : key === 'PageDown' ? sameDay(s, 1) : null;
};
