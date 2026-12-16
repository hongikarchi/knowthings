import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/search.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** One order: a value, and what is shown for it (the value itself when left out). */
export type SortOption = string | { value: string; label?: ReactNode };

/** 정렬 (Sort control): the order of the same list. Registry: `sort-control` in src/lib/ui/topics/search.ts.
    `className` and the root's attributes go to the root. */
export interface SortControlProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange' | 'defaultValue'
> {
  /** Whether the menu is open. Given, it is controlled; left out, the control keeps its own state. */
  expanded?: 'false' | 'true';
  /** The first value of `expanded` when the control keeps its own state. */
  defaultExpanded?: 'false' | 'true';
  /** Called with the new value when the menu opens or closes. */
  onExpandedChange?: (expanded: 'false' | 'true') => void;
  size?: 'm' | 's';
  /** The orders. */
  options: SortOption[];
  /** The current order. Given, it is controlled; left out, the control keeps its own, from `defaultValue` or the
      first option. Written on the root as data-value. */
  value?: string;
  defaultValue?: string;
  /** Called with the order picked. */
  onChange?: (value: string) => void;
  /** Which edge of the button the menu lines up with; `end` for a control at the right of a bar. */
  align?: 'start' | 'end';
  /** The menu's name. */
  menuLabel?: string;
}

const valueOf = (o: SortOption) => (typeof o === 'string' ? o : o.value);
const labelOf = (o: SortOption) => (typeof o === 'string' ? o : (o.label ?? o.value));

export function SortControl({
  expanded,
  defaultExpanded = 'false',
  onExpandedChange,
  size = 'm',
  options,
  value,
  defaultValue,
  onChange,
  align = 'start',
  menuLabel = '정렬 기준',
  className,
  ...rest
}: SortControlProps) {
  const [ownOpen, setOwnOpen] = useState(defaultExpanded);
  const [ownValue, setOwnValue] = useState(defaultValue ?? (options[0] && valueOf(options[0])));
  const open = expanded ?? ownOpen;
  const current = value ?? ownValue;
  const picked = options.find((o) => valueOf(o) === current);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  const setOpen = (next: 'false' | 'true', refocus = false) => {
    if (next === open) return;
    if (expanded === undefined) setOwnOpen(next);
    onExpandedChange?.(next);
    if (refocus) button.current?.focus();
  };
  const pick = (v: string) => {
    if (value === undefined) setOwnValue(v);
    onChange?.(v);
    setOpen('false', true);
  };
  const items = () => [
    ...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitemradio]') ?? []),
  ];

  // on opening, focus the current order; a press outside closes
  useEffect(() => {
    if (open !== 'true') return;
    const all = items();
    (all.find((o) => o.getAttribute('aria-checked') === 'true') ?? all[0])?.focus();
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen('false');
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
    // setOpen reads the latest props on each render; the effect runs again only when the menu opens or closes
  }, [open]);

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      all[(to + all.length) % all.length]?.focus();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen('false', true);
    } else if (e.key === 'Tab') setOpen('false');
  };

  return (
    <div
      ref={root}
      className={cx('ui-sort-control', className)}
      {...dataProps({ expanded: open, size, value: current })}
      {...rest}
    >
      <button
        ref={button}
        type="button"
        className="ui-button ui-sort-control__button"
        data-variant="secondary"
        data-size={size}
        aria-haspopup="menu"
        aria-expanded={open === 'true'}
        onClick={() => setOpen(open === 'true' ? 'false' : 'true')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen('true');
          } else if (e.key === 'Escape' && open === 'true') {
            e.stopPropagation();
            setOpen('false');
          }
        }}
      >
        {uiIcon('arrow-up-down')}
        <span className="ui-sort-control__value">
          {picked !== undefined ? labelOf(picked) : current}
        </span>
        {uiIcon('chevron-down', 's')}
      </button>
      <div
        ref={menu}
        className="ui-float"
        role="menu"
        aria-label={menuLabel}
        {...(align === 'end' ? { 'data-align': 'end' } : {})}
        hidden={open !== 'true'}
        onKeyDown={onMenuKey}
      >
        {options.map((o) => (
          <button
            key={valueOf(o)}
            type="button"
            className="ui-opt"
            role="menuitemradio"
            aria-checked={valueOf(o) === current}
            data-value={valueOf(o)}
            onClick={() => pick(valueOf(o))}
          >
            {labelOf(o)}
          </button>
        ))}
      </div>
    </div>
  );
}
