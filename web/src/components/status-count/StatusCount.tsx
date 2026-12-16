import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { uiCountWords, cx, dataProps, uiIcon } from '../../lib/ui/react';
import { statusSigns, useStatusWord, type WorkStatus } from '../status-tag/StatusTag';

/** 상태별 개수 (Status count): a status with the number of items in it; pressing it filters the list to that status.
    Registry: `status-count` in src/lib/ui/topics/basics.ts. A row of them is a group (`role="group"` with an
    `aria-label`) whose caller keeps which one is on, as the registry's sample keeps one at a time. */
export interface StatusCountProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  status?: WorkStatus;
  /** Whether the status is the one the list is filtered to. Given, the button is controlled; left out, it keeps its
      own state. */
  selected?: 'false' | 'true';
  /** The first value of `selected` when the button keeps its own state. */
  defaultSelected?: 'false' | 'true';
  /** Called with the new value when the button is pressed. */
  onSelectedChange?: (selected: 'false' | 'true') => void;
  /** A shown state, for pictures; `disabled` also disables the button. */
  state?: 'default' | 'hover' | 'focus' | 'disabled';
  /** `s` is lower and closer, for a narrow column where several must stand on one line. */
  size?: 'm' | 's';
  /** The number of items in the status, in tabular figures. A number, or a string of digits (3, '3'), is shown as digits and
      read with `countLabel`'s words; anything else (a word, an element) is shown and read as given. */
  count?: ReactNode;
  /** The words a numeric count is read with (3개, 3건); the digits alone are what is shown. A string, as it is hidden
      text. */
  countLabel?: (count: number) => string;
  /** The label; by default (or when empty) the status word, the project's own where `StatusWords` gives one. */
  children?: ReactNode;
}

export function StatusCount({
  status = 'todo',
  selected,
  defaultSelected = 'false',
  onSelectedChange,
  state = 'default',
  size = 'm',
  count,
  countLabel,
  children,
  className,
  disabled,
  onClick,
  type = 'button',
  ...rest
}: StatusCountProps) {
  const [own, setOwn] = useState(defaultSelected);
  const on = selected ?? own;
  const word = useStatusWord(status);
  return (
    <button
      type={type}
      className={cx('ui-status-count', className)}
      {...dataProps({ status, selected: on, state, size: size === 's' ? size : undefined })}
      data-value={status}
      aria-pressed={on === 'true'}
      disabled={disabled || state === 'disabled'}
      onClick={(e) => {
        onClick?.(e);
        const next = on === 'true' ? 'false' : 'true';
        if (selected === undefined) setOwn(next);
        onSelectedChange?.(next);
      }}
      {...rest}
    >
      {uiIcon(statusSigns[status] ?? 'circle')}
      <span className="ui-status-count__label">
        {children === '' || children == null ? word : children}
      </span>
      <span className="ui-status-count__count">{uiCountWords(count, countLabel)}</span>
    </button>
  );
}
