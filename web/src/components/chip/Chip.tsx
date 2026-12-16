import { useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 칩 (Chip): turns a condition on and off (`filter`), or shows a chosen thing that can be removed (`input`).
    Registry: `chip` in src/lib/ui/topics/basics.ts. */
export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  /** `filter` is a pressable toggle (its root a button); `input` is a box with a remove button (its root a span).
      The button's own `type` is always "button". */
  type?: 'filter' | 'input';
  /** Whether a filter chip is on. Given, the chip is controlled; left out, it keeps its own state. */
  selected?: 'false' | 'true';
  /** The first value of `selected` when the chip keeps its own state. */
  defaultSelected?: 'false' | 'true';
  /** Called with the new value when a filter chip is pressed. */
  onSelectedChange?: (selected: 'false' | 'true') => void;
  /** A shown state, for pictures; `disabled` also disables the chip. */
  state?: 'default' | 'hover' | 'focus' | 'disabled';
  /** `s` is lower and closer, for a narrow column where several must stand on one line. */
  size?: 'm' | 's';
  /** Called when the remove button of an input chip is pressed. */
  onRemove?: () => void;
  /** The remove button's name; by default the label and "지우기". */
  removeLabel?: string;
  /** The label. */
  children?: ReactNode;
}

export function Chip({
  type = 'filter',
  selected,
  defaultSelected = 'false',
  onSelectedChange,
  state = 'default',
  size = 'm',
  onRemove,
  removeLabel,
  children,
  className,
  disabled,
  onClick,
  ...rest
}: ChipProps) {
  const [own, setOwn] = useState(defaultSelected);
  const on = selected ?? own;
  const off = disabled || state === 'disabled';
  const data = dataProps({ type, selected: on, state, size: size === 's' ? size : undefined });
  if (type === 'input')
    return (
      <span className={cx('ui-chip', className)} {...data}>
        {children}
        <button
          type="button"
          className="ui-chip__remove"
          aria-label={removeLabel ?? `${typeof children === 'string' ? `${children} ` : ''}지우기`}
          disabled={off}
          onClick={(e: MouseEvent<HTMLButtonElement>) => {
            onClick?.(e);
            onRemove?.();
          }}
          {...rest}
        >
          {uiIcon('close', 's')}
        </button>
      </span>
    );
  return (
    <button
      type="button"
      className={cx('ui-chip', className)}
      {...data}
      aria-pressed={on === 'true'}
      disabled={off}
      onClick={(e) => {
        onClick?.(e);
        const next = on === 'true' ? 'false' : 'true';
        if (selected === undefined) setOwn(next);
        onSelectedChange?.(next);
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
