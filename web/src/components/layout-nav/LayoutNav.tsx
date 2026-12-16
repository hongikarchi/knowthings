import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import '../../lib/layout/layout.css';
import { cx } from '../../lib/ui/react';

/** 이전, 다음 (Previous and next): the page turns at the two bottom corners of a page; next is filled, previous only
    outlined, and on a 16:9 deck next names the next page. Registry: `nav` in src/lib/catalog/layout/furniture.ts,
    drawn by `Layout.page` as part of a page's furniture. A part of a page: `LayoutPage` places it (its `back` and
    `next`), and the page's `frame` and `mode` set its size and colour, so it takes neither (ADR-005). Where it leads
    is the caller's `onClick`. */
export interface LayoutNavProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `next` at the bottom right, `back` at the bottom left. */
  dir?: 'next' | 'back';
  /** The words on the button (← 이전, 다음 쪽 →): its name. */
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function LayoutNav({ dir = 'next', className, ...rest }: LayoutNavProps) {
  return <button type="button" className={cx('layout-nav', className)} data-dir={dir} {...rest} />;
}
