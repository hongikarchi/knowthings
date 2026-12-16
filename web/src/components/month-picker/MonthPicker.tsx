import { useState, type HTMLAttributes } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/date.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

const pad = (n: number) => String(n).padStart(2, '0');
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

/** 월 선택 (Month picker): a year with its twelve months; the arrows step the year, a press chooses a month. Registry:
    `month-picker` in src/lib/ui/topics/date.ts. Months are `YYYY-MM`. `className` and the root's attributes go to the
    root. */
export interface MonthPickerProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange' | 'defaultValue'
> {
  /** A shown state, for pictures; on a live screen hover comes from CSS. */
  state?: 'default' | 'hover';
  /** The chosen month. Given, it is controlled; left out, the picker keeps its own from `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Called with the month pressed. */
  onChange?: (value: string) => void;
  /** The year shown. Given, it is controlled; left out, the picker keeps its own, starting at `defaultYear`, the
      chosen month's year or this month's. */
  year?: number;
  defaultYear?: number;
  /** Called with the year the arrows step to. */
  onYearChange?: (year: number) => void;
  /** This month (`YYYY-MM`), marked on the grid; the real one when left out. */
  now?: string;
}

export function MonthPicker({
  state = 'default',
  value,
  defaultValue,
  onChange,
  year,
  defaultYear,
  onYearChange,
  now = thisMonth(),
  className,
  ...rest
}: MonthPickerProps) {
  const [ownValue, setOwnValue] = useState(defaultValue);
  const chosen = value ?? ownValue;
  const [ownYear, setOwnYear] = useState(defaultYear ?? +(chosen ?? now).slice(0, 4));
  /* a controlled month set from outside brings its year into view when the year is the picker's own; checked while
     rendering, as InlineCalendar does */
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (year === undefined && value && +value.slice(0, 4) !== ownYear)
      setOwnYear(+value.slice(0, 4));
  }
  const shown = year ?? ownYear;
  const step = (k: number) => {
    if (year === undefined) setOwnYear(shown + k);
    onYearChange?.(shown + k);
  };
  const choose = (m: string) => {
    if (value === undefined) setOwnValue(m);
    onChange?.(m);
  };
  return (
    <div
      className={cx('ui-month-picker', className)}
      {...dataProps({ state, year: String(shown), value: chosen })}
      {...rest}
    >
      <div className="ui-month-picker__head">
        <button
          type="button"
          className="ui-inline-calendar__step"
          data-step="-1"
          aria-label="이전 해"
          onClick={() => step(-1)}
        >
          {uiIcon('chevron-left')}
        </button>
        <b className="ui-tabular">{shown}</b>
        <button
          type="button"
          className="ui-inline-calendar__step"
          data-step="1"
          aria-label="다음 해"
          onClick={() => step(1)}
        >
          {uiIcon('chevron-right')}
        </button>
      </div>
      <div className="ui-month-picker__grid">
        {Array.from({ length: 12 }, (_, i) => {
          const m = `${shown}-${pad(i + 1)}`;
          return (
            <button
              key={m}
              type="button"
              data-month={m}
              aria-pressed={m === chosen}
              {...(m === now ? { 'data-now': '' } : {})}
              onClick={() => choose(m)}
            >
              {i + 1}월
            </button>
          );
        })}
      </div>
    </div>
  );
}
