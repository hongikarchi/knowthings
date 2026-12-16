import { useRef, useState, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/date.css';
import { cx } from '../../lib/ui/react';

/** One preset: its value and its words. What dates it stands for is the caller's (it depends on today). */
export interface DatePreset {
  value: string;
  label: ReactNode;
}

/** The registry's presets. */
export const defaultPresets: DatePreset[] = [
  { value: 'today', label: '오늘' },
  { value: 'week', label: '이번 주' },
  { value: 'last7', label: '지난 7일' },
  { value: 'month', label: '이번 달' },
];

/** 빠른 기간 (Date presets): the periods used often, as chips of which one is chosen at a time; choosing one sets the
    dates the screen shows. Registry: `date-presets` in src/lib/ui/topics/date.ts. A radio group: one chip is in the
    tab order, the arrow keys move to the next or previous chip and choose it, round the end. The dates a preset
    stands for, and the line that shows them, are the caller's. `className` and the root's attributes go to the root;
    its name is "빠른 기간" unless an `aria-label` is given. */
export interface DatePresetsProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange' | 'defaultValue'
> {
  /** The presets, in order. */
  options?: DatePreset[];
  /** The chosen preset's value. Given, it is controlled; left out, the chips keep their own from `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Called with the preset chosen. */
  onChange?: (value: string) => void;
}

const KEYS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export function DatePresets({
  options = defaultPresets,
  value,
  defaultValue,
  onChange,
  className,
  onKeyDown,
  ...rest
}: DatePresetsProps) {
  const [own, setOwn] = useState(defaultValue);
  const chosen = value ?? own;
  const root = useRef<HTMLDivElement>(null);
  // The chip in the tab order: the chosen one, or the first while none is chosen.
  const stop = options.some((o) => o.value === chosen) ? chosen : options[0]?.value;
  const choose = (v: string) => {
    if (value === undefined) setOwn(v);
    onChange?.(v);
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    const k = KEYS[e.key];
    const at = options.findIndex(
      (o) => o.value === (document.activeElement as HTMLElement | null)?.dataset.value,
    );
    if (e.defaultPrevented || !k || at < 0) return;
    e.preventDefault();
    const next = options[(at + k + options.length) % options.length]!.value;
    choose(next);
    root.current?.querySelector<HTMLButtonElement>(`[data-value="${CSS.escape(next)}"]`)?.focus();
  };
  return (
    <div
      ref={root}
      className={cx('ui-date-presets', className)}
      role="radiogroup"
      aria-label="빠른 기간"
      onKeyDown={keys}
      {...rest}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          className="ui-chip"
          data-value={o.value}
          aria-checked={o.value === chosen}
          tabIndex={o.value === stop ? 0 : -1}
          onClick={() => choose(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
