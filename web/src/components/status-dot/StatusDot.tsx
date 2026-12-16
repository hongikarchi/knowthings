import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/indicators.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 상태 점 (Status dot): the state of one thing, as a dot in the state colour and its word. Registry:
    `status-dot` in src/lib/ui/topics/indicators.ts. The word is required: a colour never comes alone. */
export interface StatusDotProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: 'ok' | 'warn' | 'danger' | 'neutral';
  /** The word. */
  children?: ReactNode;
}

export function StatusDot({ tone = 'ok', children, className, ...rest }: StatusDotProps) {
  return (
    <span className={cx('ui-status-dot', className)} {...dataProps({ tone })} {...rest}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}
