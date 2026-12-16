import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 숫자 줄 (Stat row): StatTiles on one grid, all one width and height. It measures its own width, not the window's:
    side by side while each tile keeps its least width, otherwise two a row; three stay three, and an odd one left at
    the end takes its whole row. Registry: `stat-row` in src/lib/ui/topics/basics.ts. Name the group for a screen
    reader with `role="group"` and `aria-label` where the figures belong together. */
export interface StatRowProps extends HTMLAttributes<HTMLDivElement> {
  /** `tiles`: separate tiles (the figures at the head of a screen). `strip`: one outlined box parted by hairlines
      (the figures of one opened thing); give its tiles `frame="none"`. */
  type?: 'tiles' | 'strip';
  /** Tiles per row: `auto` fits them to the row's width; a number fixes it at every width. */
  columns?: 'auto' | '2' | '3' | '4';
  /** The tiles: StatTiles. */
  children?: ReactNode;
}

export function StatRow({
  type = 'tiles',
  columns = 'auto',
  children,
  className,
  ...rest
}: StatRowProps) {
  return (
    <div className={cx('ui-stat-row', className)} {...dataProps({ type, columns })} {...rest}>
      {children}
    </div>
  );
}
