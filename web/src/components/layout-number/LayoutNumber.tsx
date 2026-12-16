import type { HTMLAttributes, ReactNode, Ref } from 'react';
import '../../lib/layout/layout.css';
import '../../lib/layout/parts.css';
import { cx } from '../../lib/ui/react';

/** 숫자 (Number): one number shown for itself, with a line under it saying what it is. Registry: `number` in
    src/lib/catalog/layout/page-parts.ts. A part of a page: it sits inside a `LayoutPage` (`.layout-page`), whose `frame` and `mode`
    it follows (the registry writes those two on the page, not on the number), so it takes neither; the frame sets
    its size (the A3 document keeps it at the head step, the 16:9 deck draws it large and heavy). */
export interface LayoutNumberProps extends HTMLAttributes<HTMLDivElement> {
  /** The number, as written (1,280). */
  children?: ReactNode;
  /** The line under it: what the number is. */
  note?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export function LayoutNumber({ children, note, className, ...rest }: LayoutNumberProps) {
  return (
    <div className={cx('layout-number', className)} {...rest}>
      <b className="layout-number__figure">{children}</b>
      {note !== undefined && <span className="layout-number__note">{note}</span>}
    </div>
  );
}
