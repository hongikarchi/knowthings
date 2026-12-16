import type { ButtonHTMLAttributes, CSSProperties, Ref } from 'react';
import '../../lib/layout/layout.css';
import { cx } from '../../lib/ui/react';

/** 로고 자리 (Logo slot): the office's own mark at the top left of a page, never a client's; pressed, it leads to
    the first page (the caller's `onClick`; without one it is a button that does nothing, as in the templates). Registry: `brand` in src/lib/catalog/layout/furniture.ts, drawn by
    `Layout.page` as part of a page's furniture. A part of a page: `LayoutPage` places it (its `brand`), and the page's
    `frame` and `mode` set its place and which mark shows (the white one on a dark page), so it takes neither
    (ADR-005). The button is named by the caller's `aria-label`; the two pictures are decoration. */
export interface LayoutBrandProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
> {
  /** The dark mark, for a light page. */
  ink: string;
  /** The white mark, for a dark page; left out, the dark one. */
  white?: string;
  /** The share of the picture that is empty edge around the lettering: on an A3 page the picture is moved out by it,
      so the lettering, not the edge, starts on the margin and the top line. */
  inset?: number;
  /** What the mark is called, for a screen reader (the office's name). */
  'aria-label': string;
  ref?: Ref<HTMLButtonElement>;
}

export function LayoutBrand({ ink, white, inset, className, style, ...rest }: LayoutBrandProps) {
  return (
    <button
      type="button"
      className={cx('layout-brand', className)}
      data-slot="logo"
      style={inset ? ({ '--_inset': inset, ...style } as CSSProperties) : style}
      {...rest}
    >
      <img className="layout-brand__ink" src={ink} alt="" />
      <img className="layout-brand__white" src={white ?? ink} alt="" />
    </button>
  );
}
