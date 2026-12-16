import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/empty.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 첫 사용 빈 화면 (First-use empty state): empty because nothing was made yet; it offers the first thing to do.
    Registry: `first-use-empty` in src/lib/ui/topics/empty.ts. */
export interface FirstUseEmptyProps extends HTMLAttributes<HTMLDivElement> {
  layout?: 'stack' | 'row';
  /** A quiet line under the message: what the place will hold once the first thing is made. */
  note?: ReactNode;
  /** The one action, usually a primary `Button` of size `s`: here it is the only way forward. */
  action?: ReactNode;
  /** The line: what is not there yet. */
  children?: ReactNode;
}

export function FirstUseEmpty({
  layout = 'stack',
  note,
  action,
  children,
  className,
  ...rest
}: FirstUseEmptyProps) {
  return (
    <div
      className={cx('ui-first-use-empty ui-empty-state', className)}
      {...dataProps({ layout })}
      {...rest}
    >
      <span className="ui-empty-state__icon">{uiIcon('file')}</span>
      <div className="ui-empty-state__body">
        <p className="ui-empty-state__text">{children}</p>
        {note !== undefined && <p className="ui-empty-state__note">{note}</p>}
        {action !== undefined && <div className="ui-empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
