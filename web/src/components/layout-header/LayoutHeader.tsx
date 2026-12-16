import type { HTMLAttributes, ReactNode, Ref } from 'react';
import '../../lib/layout/layout.css';
import { cx } from '../../lib/ui/react';

/** 제목 묶음 (Title block): the page's title and the line under it, in the same place on every page. Registry:
    `header` in src/lib/catalog/layout/page-frame.ts, drawn by `Layout.page`. It goes in `LayoutPage`'s `header`, whose
    `frame` and `mode` it follows (ADR-005), so it takes neither. */
export interface LayoutHeaderProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** The page's title: one per page. */
  title: ReactNode;
  /** The one line under it: what the page says, in one sentence. */
  lead?: ReactNode;
  ref?: Ref<HTMLElement>;
}

export function LayoutHeader({ title, lead, className, ...rest }: LayoutHeaderProps) {
  return (
    <header className={cx('layout-header', className)} {...rest}>
      <h1 className="layout-title" data-slot="title">
        {title}
      </h1>
      {lead ? (
        <p className="layout-lead" data-slot="lead">
          {lead}
        </p>
      ) : null}
    </header>
  );
}
