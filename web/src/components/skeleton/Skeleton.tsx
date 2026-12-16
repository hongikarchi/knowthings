import type { HTMLAttributes } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/loading.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 스켈레톤 (Skeleton): a grey stand-in for content on its way. Registry: `skeleton` in
    src/lib/ui/topics/loading.ts. It has no content of its own; a line is full width, a block 3rem high, a circle
    2rem across, and the caller may size it with `style`. Several bones of one region share one `aria-label`:
    give the others `aria-hidden`. */
export interface SkeletonProps extends HTMLAttributes<HTMLSpanElement> {
  shape?: 'text' | 'block' | 'circle';
  motion?: 'shimmer' | 'pulse' | 'none';
}

export function Skeleton({
  shape = 'text',
  motion = 'shimmer',
  className,
  ...rest
}: SkeletonProps) {
  return (
    <span
      className={cx('ui-skeleton', className)}
      {...dataProps({ shape, motion })}
      role="status"
      aria-label="불러오는 중"
      {...rest}
    />
  );
}
