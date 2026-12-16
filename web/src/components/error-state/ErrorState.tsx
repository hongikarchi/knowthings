import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/empty.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 오류 화면 (Error state): what was asked for could not be loaded. Registry: `error-state` in
    src/lib/ui/topics/empty.ts. */
export interface ErrorStateProps extends HTMLAttributes<HTMLDivElement> {
  layout?: 'row' | 'stack';
  /** `retrying` while the action tries again: the action's icon turns, and the root is marked busy. */
  state?: 'default' | 'retrying';
  /** What went wrong, in a line under the message; a code of the machine goes in `<code>`. */
  cause?: ReactNode;
  /** The one action, usually a secondary `Button` of size `s` with the refresh icon (다시 시도). */
  action?: ReactNode;
  /** The line: what could not be done. */
  children?: ReactNode;
}

export function ErrorState({
  layout = 'row',
  state = 'default',
  cause,
  action,
  children,
  className,
  ...rest
}: ErrorStateProps) {
  return (
    <div
      className={cx('ui-error-state ui-empty-state', className)}
      {...dataProps({ layout, state })}
      aria-busy={state === 'retrying' || undefined}
      {...rest}
    >
      <span className="ui-empty-state__icon">{uiIcon('alert')}</span>
      <div className="ui-empty-state__body">
        <p className="ui-empty-state__text">{children}</p>
        {cause !== undefined && <p className="ui-empty-state__note">{cause}</p>}
        {action !== undefined && <div className="ui-empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
