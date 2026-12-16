import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 뱃지 (Badge): a count, or a dot, for what is new. Registry: `badge` in src/lib/ui/topics/feedback.ts.
    A dot shows no `children`; give it `aria-label` when nothing near it says what it means. */
export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  type?: 'count' | 'dot';
  tone?: 'strong' | 'neutral' | 'danger';
  /** The count. */
  children?: ReactNode;
}

export function Badge({
  type = 'count',
  tone = 'strong',
  children,
  className,
  ...rest
}: BadgeProps) {
  return (
    <span className={cx('ui-badge', className)} {...dataProps({ type, tone })} {...rest}>
      {type === 'count' ? children : null}
    </span>
  );
}
