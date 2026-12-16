import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/loading.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 스피너 (Spinner): a short wait of unknown length. Registry: `spinner` in src/lib/ui/topics/loading.ts. It is a
    live status: with `label="true"` its words are shown beside the ring; without, they are its aria-label. */
export interface SpinnerProps extends HTMLAttributes<HTMLSpanElement> {
  size?: 'm' | 's' | 'l';
  /** `true` shows the words beside the ring. */
  label?: 'false' | 'true';
  /** What is being waited for; 불러오는 중 when left out. Hidden, only a string can be read out. */
  children?: ReactNode;
}

export function Spinner({
  size = 'm',
  label = 'false',
  children = '불러오는 중',
  className,
  ...rest
}: SpinnerProps) {
  const shown = label === 'true';
  return (
    <span
      className={cx('ui-spinner', className)}
      {...dataProps({ size, label })}
      role="status"
      aria-label={shown ? undefined : typeof children === 'string' ? children : '불러오는 중'}
      {...rest}
    >
      {shown ? children : null}
    </span>
  );
}
