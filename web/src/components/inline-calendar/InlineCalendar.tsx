import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/date.css';
import {
  addDays,
  addMonths,
  iso,
  longDay,
  monthDays,
  monthTitle,
  parseDay,
  WEEKDAYS,
} from '../../lib/ui/days';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

const KEYS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** 인라인 캘린더 (Inline calendar): a month grid always open on the page; pressing a day chooses it. Registry:
    `inline-calendar` in src/lib/ui/topics/date.ts. The arrows above step the month; on a day, the arrow keys move a
    day or a week, into the next or previous month when they cross it. Days with an event carry a dot (with
    `dots="true"`) and the event's name in their label. Dates are `YYYY-MM-DD`, months `YYYY-MM`. `className`, `ref`
    and the root's attributes go to the root. */
export interface InlineCalendarProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> {
  /** `true` marks the days that have an event with a dot. */
  dots?: 'true' | 'false';
  /** The chosen day. Given, it is controlled; left out, the calendar keeps its own from `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Called with the day pressed. */
  onChange?: (value: string) => void;
  /** The month shown. Given, it is controlled; left out, the calendar keeps its own, starting at `defaultMonth`,
      the chosen day's month or today's. */
  month?: string;
  defaultMonth?: string;
  /** Called with the month the arrows or the keys step to, or the month of a day pressed outside it. */
  onMonthChange?: (month: string) => void;
  /** The events by day, by name (`{ '2026-12-14': '설계 회의' }`). */
  events?: Record<string, string>;
  /** Today, marked on the grid; the real today when left out. */
  today?: string;
  /** `range` chooses a start and an end instead of one day (the date range picker's grid): the days between them
      share the selected ground. The first press sets the start; the next sets the end, or becomes the start when it
      is earlier; a press after a whole range starts a new one. */
  mode?: 'single' | 'range';
  /** In range mode, the chosen range (`to` left out while the end is being chosen). Given, it is controlled; left
      out, the calendar keeps its own from `defaultRange`. */
  range?: DateRange;
  defaultRange?: DateRange;
  /** In range mode, called with the range after each press. */
  onRangeChange?: (range: DateRange) => void;
  ref?: Ref<HTMLDivElement>;
}

/** A range of days, `YYYY-MM-DD`; `to` is left out while the end is being chosen. */
export interface DateRange {
  from?: string;
  to?: string;
}

/** The range after a press on day `s`, as the registry's calendar picks it. */
export const nextRange = ({ from, to }: DateRange, s: string): DateRange =>
  !from || to ? { from: s } : s < from ? { from: s, to: from } : { from, to: s };

export function InlineCalendar({
  dots = 'true',
  value,
  defaultValue,
  onChange,
  month,
  defaultMonth,
  onMonthChange,
  events = {},
  today = iso(new Date()),
  mode = 'single',
  range,
  defaultRange = {},
  onRangeChange,
  className,
  ...rest
}: InlineCalendarProps) {
  const ranged = mode === 'range';
  const [ownValue, setOwnValue] = useState(defaultValue);
  const chosen = ranged ? undefined : (value ?? ownValue);
  const [ownRange, setOwnRange] = useState(defaultRange);
  const span = ranged ? (range ?? ownRange) : {};
  const [ownMonth, setOwnMonth] = useState(
    defaultMonth ?? (chosen ?? span.from ?? today).slice(0, 7),
  );
  /* a controlled day set from outside (a date typed in a field) brings its month into view when the month is the
     calendar's own; checked while rendering, as React's "store the previous value" pattern */
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (month === undefined && value && value.slice(0, 7) !== ownMonth)
      setOwnMonth(value.slice(0, 7));
  }
  /* the same for a controlled range set from outside: its start's month comes into view */
  const [seenFrom, setSeenFrom] = useState(range?.from);
  if (range?.from !== seenFrom) {
    setSeenFrom(range?.from);
    if (month === undefined && range?.from && range.from.slice(0, 7) !== ownMonth)
      setOwnMonth(range.from.slice(0, 7));
  }
  const shown = month ?? ownMonth;
  const grid = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);
  /* after a key or a press, the focus is on that day once the month is drawn */
  useEffect(() => {
    if (!focusNext.current) return;
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${focusNext.current}"]`)?.focus();
    focusNext.current = null;
  });
  const goMonth = (m: string) => {
    if (m === shown) return;
    if (month === undefined) setOwnMonth(m);
    onMonthChange?.(m);
  };
  const choose = (s: string) => {
    if (ranged) {
      const next = nextRange(span, s);
      if (range === undefined) setOwnRange(next);
      onRangeChange?.(next);
    } else {
      if (value === undefined) setOwnValue(s);
      onChange?.(s);
    }
    if (s.slice(0, 7) !== shown) {
      focusNext.current = s;
      goMonth(s.slice(0, 7));
    }
  };
  const keys = (e: KeyboardEvent<HTMLButtonElement>) => {
    const k = KEYS[e.key];
    const s = e.currentTarget.dataset.date;
    if (!k || !s) return;
    e.preventDefault();
    const to = addDays(s, k);
    /* a day of this month takes the focus now; a day of another month, once that month is drawn */
    if (to.slice(0, 7) === shown)
      grid.current?.querySelector<HTMLButtonElement>(`[data-date="${to}"]`)?.focus();
    else {
      focusNext.current = to;
      goMonth(to.slice(0, 7));
    }
  };
  const days = monthDays(shown);
  const marked = dots === 'true';
  const title = monthTitle(shown);
  return (
    <div
      className={cx('ui-inline-calendar', className)}
      data-month={shown}
      {...dataProps({
        value: chosen,
        ...(ranged ? { mode, from: span.from, to: span.to } : {}),
        dots: marked ? '' : undefined,
      })}
      {...rest}
    >
      <div className="ui-inline-calendar__head">
        <button
          type="button"
          className="ui-inline-calendar__step"
          data-step="-1"
          aria-label="이전 달"
          onClick={() => goMonth(addMonths(shown, -1))}
        >
          {uiIcon('chevron-left')}
        </button>
        <b className="ui-inline-calendar__title">{title}</b>
        <button
          type="button"
          className="ui-inline-calendar__step"
          data-step="1"
          aria-label="다음 달"
          onClick={() => goMonth(addMonths(shown, 1))}
        >
          {uiIcon('chevron-right')}
        </button>
      </div>
      <div ref={grid} className="ui-inline-calendar__grid" role="group" aria-label={title}>
        {WEEKDAYS.map((w) => (
          <span key={w} className="ui-inline-calendar__wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {days.map((s) => {
          const ev = marked ? events[s] : undefined;
          const inside = !!(span.from && span.to && s >= span.from && s <= span.to);
          const edge = span.from === s ? 'start' : span.to === s ? 'end' : undefined;
          return (
            <button
              key={s}
              type="button"
              className="ui-inline-calendar__day"
              data-date={s}
              {...(s.slice(0, 7) !== shown ? { 'data-outside': '' } : {})}
              {...(s === today ? { 'data-today': '', 'aria-current': 'date' as const } : {})}
              {...(inside ? { 'data-in': '' } : {})}
              {...(edge ? { 'data-edge': edge } : {})}
              {...(ev ? { 'data-dot': '', title: ev } : {})}
              aria-pressed={s === chosen || !!edge}
              aria-label={longDay(s) + (ev ? ', ' + ev : '')}
              onClick={() => choose(s)}
              onKeyDown={keys}
            >
              <span>{parseDay(s).getDate()}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
