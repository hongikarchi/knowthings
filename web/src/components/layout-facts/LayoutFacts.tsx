import type { HTMLAttributes, ReactNode, Ref } from 'react';
import '../../lib/layout/layout.css';
import '../../lib/layout/parts.css';
import { cx } from '../../lib/ui/react';

/** One row: what (the key, on the left) and its value. */
export interface LayoutFactsRow {
  key: ReactNode;
  value: ReactNode;
}

/** 요약 표 (Key-value table): keys and values paired row by row, under a head. Registry: `facts` in
    src/lib/catalog/layout/page-parts.ts, drawn by the layout system's `h.facts` (src/lib/layout/layout.ts). A part of
    a page: it sits inside a `LayoutPage` (`.layout-page`), whose `frame` and `mode` it follows (the registry writes those two on the
    page, not on the table), so it takes neither. As `h.facts`, `align` and `rules` are written only when they are
    not the default. */
export interface LayoutFactsProps extends HTMLAttributes<HTMLDListElement> {
  /** `start` sets the values against their keys, read as lines; `end` (the default) aligns them right. */
  align?: 'end' | 'start';
  /** `none` leaves out the rule between rows. */
  rules?: 'ruled' | 'none';
  /** The head above the rows (묶음 이름). */
  head?: ReactNode;
  /** The rows, in order. */
  rows: LayoutFactsRow[];
  /** The width of the key column, a CSS length (`8em`); by default the widest key. */
  keyWidth?: string;
  ref?: Ref<HTMLDListElement>;
}

export function LayoutFacts({
  align = 'end',
  rules = 'ruled',
  head,
  rows,
  keyWidth,
  className,
  style,
  ...rest
}: LayoutFactsProps) {
  return (
    <dl
      className={cx('layout-facts', className)}
      {...(align === 'start' ? { 'data-align': 'start' } : {})}
      {...(rules === 'none' ? { 'data-rules': 'none' } : {})}
      style={
        keyWidth
          ? ({ '--_key': keyWidth, ...style } as HTMLAttributes<HTMLDListElement>['style'])
          : style
      }
      {...rest}
    >
      {/* as h.facts: an empty head draws none */}
      {head ? <div className="layout-facts__head">{head}</div> : null}
      {rows.map((r, i) => (
        <div key={i} className="layout-facts__row">
          <dt className="layout-facts__key">{r.key}</dt>
          <dd className="layout-facts__value">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
