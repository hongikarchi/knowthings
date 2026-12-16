import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css'; /* .ui-input and .ui-label of the field */
import '../../lib/ui/topics/date.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';
import { InlineCalendar, type DateRange } from '../inline-calendar/InlineCalendar';

const pad = (n: number) => String(n).padStart(2, '0');
const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y!, m! - 1, d || 1);
};
const short = (s: string) => {
  const d = parse(s);
  return `${d.getMonth() + 1}.${pad(d.getDate())}`;
};
const dayCount = (a: string, b: string) =>
  Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5) + 1;

/** A whole range: both days, `YYYY-MM-DD`. */
export interface WholeRange {
  from: string;
  to: string;
}

/** 기간 선택 (Date range picker): a field that shows a start, an end and how many days, and opens a month grid in a
    floating panel to choose them. Registry: `date-range-picker` in src/lib/ui/topics/date.ts. In the panel the first
    press sets the start and the second the end (an earlier day becomes the start); the panel closes a moment after
    the end is chosen and the focus goes back to the field. The panel sits in the top layer under the field, so a frame
    around it does not cut it; Escape or a press outside closes it. `className` and the root's attributes go to the
    root. */
export interface DateRangePickerProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange' | 'defaultValue'
> {
  /** Whether the panel is open. Given, it is controlled; left out, the picker keeps its own state. The open panel is
      the live one in the top layer, not the registry's specimen drawn in place (`data-static`): a server render
      leaves it hidden until the page runs. */
  expanded?: 'false' | 'true';
  defaultExpanded?: 'false' | 'true';
  /** Called with the new value when the field is pressed, the range is chosen, or the panel is dismissed. */
  onExpandedChange?: (expanded: 'false' | 'true') => void;
  /** The name above the field. */
  label?: ReactNode;
  /** The range. Given, it is controlled; left out, the picker keeps its own from `defaultValue`. */
  value?: WholeRange;
  defaultValue?: WholeRange;
  /** Called with the range once its end is chosen. */
  onChange?: (value: WholeRange) => void;
  /** The field's words while there is no range. */
  placeholder?: ReactNode;
  /** Today, marked on the grid; the real today when left out. */
  today?: string;
}

export function DateRangePicker({
  expanded,
  defaultExpanded = 'false',
  onExpandedChange,
  label,
  value,
  defaultValue,
  onChange,
  placeholder = '기간을 고르세요',
  today,
  className,
  ...rest
}: DateRangePickerProps) {
  const [ownOpen, setOwnOpen] = useState(defaultExpanded);
  const shown = expanded ?? ownOpen;
  const open = shown === 'true';
  const [ownValue, setOwnValue] = useState(defaultValue);
  const range = value ?? ownValue;
  // While the panel is open the grid holds a draft: the start alone until the end is chosen.
  const [draft, setDraft] = useState<DateRange>(range ?? {});
  const [done, setDone] = useState(false);
  // Each opening draws the grid anew, at the range's month.
  const [opened, setOpened] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  // Opened by a person (a press or a key), not by the first render: only then does a day take the focus.
  const focusOnOpen = useRef(false);
  const ids = useId();
  const labelId = `${ids}l`,
    valueId = `${ids}v`;

  const setOpen = (next: boolean, focusButton = false) => {
    clearTimeout(timer.current);
    focusOnOpen.current = next;
    const v = next ? 'true' : 'false';
    if (expanded === undefined) setOwnOpen(v);
    onExpandedChange?.(v);
    if (focusButton) button.current?.focus();
  };

  /* on opening: the draft starts from the range and the grid is drawn anew */
  const [was, setWas] = useState(open);
  if (open !== was) {
    setWas(open);
    if (open) {
      setDraft(range ?? {});
      setDone(false);
      setOpened((n) => n + 1);
    }
  }

  /* the panel in the top layer: shown and hidden with the state, and placed under the field (as the registry's
     date-pop places it) */
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el?.showPopover) return;
    if (!open) {
      if (el.matches(':popover-open')) el.hidePopover();
      return;
    }
    if (!el.matches(':popover-open')) el.showPopover();
    const place = () => {
      const b = button.current!.getBoundingClientRect(),
        r = el.getBoundingClientRect(),
        gap = 4;
      let top = b.bottom + gap;
      if (top + r.height > innerHeight - 8) top = Math.max(8, b.top - gap - r.height);
      el.style.left = `${Math.max(8, Math.min(b.left, innerWidth - r.width - 8))}px`;
      el.style.top = `${top}px`;
    };
    place();
    /* opened by a person: the start, or today, takes the focus */
    if (focusOnOpen.current)
      (
        el.querySelector<HTMLElement>('[data-edge="start"]') ??
        el.querySelector<HTMLElement>('[data-today]') ??
        el.querySelector<HTMLElement>('.ui-inline-calendar__day')
      )?.focus({ preventScroll: true });
    focusOnOpen.current = false;
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [open, opened]);

  /* while open, a press outside the field and the panel closes it, and so does Escape wherever the focus is (a
     manual popover has neither of the browser's own) */
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setOpen(false, true);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  });

  useEffect(() => () => clearTimeout(timer.current), []);

  const pick = (next: DateRange) => {
    clearTimeout(timer.current);
    setDraft(next);
    setDone(false);
    if (!next.from || !next.to) return;
    const whole = { from: next.from, to: next.to };
    if (value === undefined) setOwnValue(whole);
    onChange?.(whole);
    setDone(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false, true), 300);
  };

  const note =
    draft.from && draft.to && done
      ? `${short(draft.from)} – ${short(draft.to)} · ${dayCount(draft.from, draft.to)}일`
      : draft.from && !draft.to
        ? `${short(draft.from)} 부터, 끝날을 고르세요`
        : '시작일을 고른 뒤 끝날을 고르세요';

  return (
    <div
      ref={root}
      className={cx('ui-date-range-picker', className)}
      {...dataProps({ expanded: shown })}
      {...rest}
    >
      <span className="ui-label" id={labelId}>
        {label}
      </span>
      <button
        ref={button}
        type="button"
        className="ui-input ui-date-picker__button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${valueId}`}
        onClick={() => setOpen(!open)}
      >
        <span className="ui-date-range-picker__value" id={valueId}>
          {range ? (
            <>
              <b>{short(range.from)}</b>
              <i>–</i>
              <b>{short(range.to)}</b>
              <em>{dayCount(range.from, range.to)}일</em>
            </>
          ) : (
            placeholder
          )}
        </span>
        {uiIcon('calendar')}
      </button>
      <div
        ref={panel}
        className="ui-float ui-date-picker__pop"
        popover="manual"
        role="dialog"
        aria-label="기간 고르기"
      >
        <InlineCalendar
          key={opened}
          mode="range"
          dots="false"
          range={draft}
          onRangeChange={pick}
          {...(today ? { today } : {})}
        />
        <p className="ui-date-range-picker__note">{note}</p>
      </div>
    </div>
  );
}
