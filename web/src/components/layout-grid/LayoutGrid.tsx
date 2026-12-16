import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from 'react';
import '../../lib/layout/layout.css';
import { cx } from '../../lib/ui/react';

/** 그리드 (Grid): the columns and rows of a page's content area, in which slots take their place. Registry: `grid` in
    src/lib/catalog/layout/page-frame.ts; layout.css draws it (12 columns and 6 rows on the A3 frame, which the 16:9
    deck follows). It fills the page's body: it sits inside a `LayoutPage` (`.layout-page`), whose `frame` and `mode` it follows (the
    registry writes those two on the page, not on the grid), so it takes neither. */
export interface LayoutGridProps extends HTMLAttributes<HTMLDivElement> {
  /** Another column count for this page alone (10 for a row of five); the outer frame never changes. */
  columns?: number;
  /** The slots (`LayoutSlot`). */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export function LayoutGrid({ columns, className, style, children, ...rest }: LayoutGridProps) {
  return (
    <div
      className={cx('layout-grid', className)}
      style={columns ? ({ '--_cols': columns, ...style } as CSSProperties) : style}
      {...rest}
    >
      {children}
    </div>
  );
}

/** 슬롯 (Slot): one place on the grid, written as grid lines, as the layout system's `h.slot`: `cols="1 / 5"` takes
    columns 1 to 4. Both are always written, so a slot inside a slot never takes its parent's place. */
export interface LayoutSlotProps extends HTMLAttributes<HTMLDivElement> {
  /** The slot's name, as a template names it (`title`, `pictures`); written as data-slot. */
  name: string;
  /** The columns, as grid lines; the whole width when left out. */
  cols?: string;
  /** The rows, as grid lines; the whole height when left out. */
  rows?: string;
  /** What fills the place. */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export function LayoutSlot({
  name,
  cols = '1 / -1',
  rows = '1 / -1',
  className,
  style,
  children,
  ...rest
}: LayoutSlotProps) {
  return (
    <div
      className={cx('layout-slot', className)}
      data-slot={name}
      style={{ '--_col': cols, '--_row': rows, ...style } as CSSProperties}
      {...rest}
    >
      {children}
    </div>
  );
}
