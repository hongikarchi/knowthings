import {
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import { cx, dataProps } from '../../lib/ui/react';

/** One way of seeing: its value, and what the button shows (an icon may stand before the words). */
export interface Segment {
  value: string;
  label: ReactNode;
}

/** 세그먼트 (Segmented control): buttons joined in a row, one chosen, that change only how the same content is seen.
    Registry: `segmented-control` in src/lib/ui/topics/form.ts. A radio group: the chosen button is the one Tab
    reaches, and the arrow keys move the choice round the ends. */
export interface SegmentedControlProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange' | 'defaultValue'
> {
  size?: 'm' | 's';
  /** A shown state, for pictures; on a live screen hover and focus come from CSS. `disabled` disables the buttons. */
  state?: 'default' | 'hover' | 'focus' | 'disabled';
  /** The buttons, in order. */
  options: Segment[];
  /** The chosen value. Given, it is controlled; left out, the control keeps its own, from `defaultValue` or the
      first option. */
  value?: string;
  defaultValue?: string;
  /** Called with the value pressed or reached with the arrow keys. */
  onChange?: (value: string) => void;
  ref?: Ref<HTMLDivElement>;
}

export function SegmentedControl({
  size = 'm',
  state = 'default',
  options,
  value,
  defaultValue,
  onChange,
  className,
  onKeyDown,
  ref,
  ...rest
}: SegmentedControlProps) {
  const [own, setOwn] = useState(defaultValue ?? options[0]?.value);
  const current = value ?? own;
  const box = useRef<HTMLDivElement>(null);
  const at = Math.max(
    0,
    options.findIndex((o) => o.value === current),
  );
  const off = state === 'disabled';
  const pick = (i: number, focus = false) => {
    const o = options[i];
    if (!o) return;
    if (value === undefined) setOwn(o.value);
    onChange?.(o.value);
    if (focus) box.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[i]?.focus();
  };
  /* the arrow keys move the choice to the next or previous button, round the ends */
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    const k = (
      { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
    )[e.key];
    if (e.defaultPrevented || off || !k || !options.length) return;
    e.preventDefault();
    pick((at + k + options.length) % options.length, true);
  };
  return (
    <div
      ref={(el) => {
        // the component's own ref and the caller's, if any
        box.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
      }}
      className={cx('ui-segmented-control', className)}
      {...dataProps({ size, state })}
      role="radiogroup"
      onKeyDown={keys}
      {...rest}
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={i === at}
          tabIndex={i === at ? 0 : -1}
          disabled={off}
          onClick={() => pick(i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
