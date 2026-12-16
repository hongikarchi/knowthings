import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 툴팁 (Tooltip): says what an icon means, shown on hover or focus. Registry: `tooltip` in
    src/lib/ui/topics/feedback.ts. It sits in a `TooltipAnchor` beside what it explains, which shows it on hover
    and on focus inside (feedback.css); give the explained control `aria-describedby` with the tooltip's `id`. */
export interface TooltipProps extends HTMLAttributes<HTMLSpanElement> {
  side?: 'top' | 'bottom' | 'right' | 'left';
  /** Shown without hover, for pictures or a first hint. */
  show?: boolean;
  /** The words. */
  children?: ReactNode;
}

export function Tooltip({ side = 'top', show, children, className, ...rest }: TooltipProps) {
  return (
    <span
      className={cx('ui-tooltip', className)}
      {...dataProps({ side, show: show ? 'true' : undefined })}
      role="tooltip"
      {...rest}
    >
      {children}
    </span>
  );
}

/** The place a tooltip hangs from: the control it explains, then the `Tooltip`. */
export function TooltipAnchor({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx('ui-tooltip-anchor', className)} {...rest} />;
}
