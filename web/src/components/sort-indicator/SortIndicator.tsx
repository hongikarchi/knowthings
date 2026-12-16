import type { HTMLAttributes } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/indicators.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

const glyphs = { ascending: 'arrow-up', descending: 'arrow-down', none: 'chevrons-up-down' };

/** 정렬 표시 (Sort indicator): the arrow beside a column's name that says which way a list is sorted. Registry:
    `sort-indicator` in src/lib/ui/topics/indicators.ts. It is a picture only (aria-hidden): the column's header
    carries the order for a screen reader with its own `aria-sort`. */
export interface SortIndicatorProps extends HTMLAttributes<HTMLSpanElement> {
  direction?: 'ascending' | 'descending' | 'none';
}

export function SortIndicator({ direction = 'ascending', className, ...rest }: SortIndicatorProps) {
  return (
    <span
      className={cx('ui-sort-indicator', className)}
      {...dataProps({ direction })}
      aria-hidden="true"
      {...rest}
    >
      {uiIcon(glyphs[direction])}
    </span>
  );
}
