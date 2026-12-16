import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/empty.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 지운 뒤 빈 화면 (After delete): empty because the last thing was just deleted; it offers to undo it. Registry:
    `after-delete` in src/lib/ui/topics/empty.ts. */
export interface AfterDeleteProps extends HTMLAttributes<HTMLDivElement> {
  layout?: 'stack' | 'row';
  /** The one action, usually a secondary `Button` of size `s` that undoes the delete (되돌리기). */
  action?: ReactNode;
  /** The line: what was deleted. */
  children?: ReactNode;
}

export function AfterDelete({
  layout = 'stack',
  action,
  children,
  className,
  ...rest
}: AfterDeleteProps) {
  return (
    <div
      className={cx('ui-after-delete ui-empty-state', className)}
      {...dataProps({ layout })}
      {...rest}
    >
      <span className="ui-empty-state__icon">{uiIcon('trash')}</span>
      <div className="ui-empty-state__body">
        <p className="ui-empty-state__text">{children}</p>
        {action !== undefined && <div className="ui-empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
