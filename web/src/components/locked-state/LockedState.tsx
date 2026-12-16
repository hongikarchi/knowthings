import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/empty.css';
import { icons } from '../../lib/ui/icons';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/* lucide "lock-open". The registry adds it in src/lib/ui/topics/empty.ts when that topic loads, which a React page
   does not do; it is added here too until it moves into the icon table (src/lib/ui/icons.ts). */
icons({
  'lock-open':
    '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
});

/** 잠긴 화면 (Locked state): closed on purpose until a condition is met. Registry: `locked-state` in
    src/lib/ui/topics/empty.ts. */
export interface LockedStateProps extends HTMLAttributes<HTMLDivElement> {
  layout?: 'row' | 'stack';
  /** `unlocked` once the condition is met: the icon becomes the open lock. */
  state?: 'locked' | 'unlocked';
  /** What opens it, in a line under the message. */
  requirement?: ReactNode;
  /** The one action, usually a primary `Button` of size `s`: the way to meet the condition. */
  action?: ReactNode;
  /** The line: what is closed. */
  children?: ReactNode;
}

export function LockedState({
  layout = 'row',
  state = 'locked',
  requirement,
  action,
  children,
  className,
  ...rest
}: LockedStateProps) {
  return (
    <div
      className={cx('ui-locked-state ui-empty-state', className)}
      {...dataProps({ layout, state })}
      {...rest}
    >
      <span className="ui-empty-state__icon">
        {uiIcon(state === 'unlocked' ? 'lock-open' : 'lock')}
      </span>
      <div className="ui-empty-state__body">
        <p className="ui-empty-state__text">{children}</p>
        {requirement !== undefined && <p className="ui-empty-state__note">{requirement}</p>}
        {action !== undefined && <div className="ui-empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
