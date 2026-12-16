import type { HTMLAttributes, ReactNode, Ref } from 'react';
import '../../lib/layout/layout.css';
import { cx } from '../../lib/ui/react';

/** 쪽 번호 (Page number): the current page and the count of pages, at the bottom middle of an A3 page (a 16:9 deck
    has none). Registry: `page-number` in src/lib/catalog/layout/furniture.ts, drawn by `Layout.page` as part of a
    page's furniture. A part of a page: `LayoutPage` places it (its `pageNumber`) and its `mode` sets its colour, so
    it takes neither `frame` nor `mode` (ADR-005). */
export interface LayoutPageNumberProps extends HTMLAttributes<HTMLDivElement> {
  /** The number as written: the current page and the count (5/9). */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export function LayoutPageNumber({ className, ...rest }: LayoutPageNumberProps) {
  return <div className={cx('layout-page-number', className)} data-slot="page-number" {...rest} />;
}
