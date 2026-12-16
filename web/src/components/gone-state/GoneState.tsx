import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/empty.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** The icon of each reason, as the registry draws it. */
const SIGN = { 'broken-link': 'link', deleted: 'file-x', ended: 'clock' } as const;

/** 사라진 것 화면 (Gone state): what was asked for is no longer there (deleted, ended, or the address no longer
    leads to it). Trying again does not help and nothing is undone here; the action leads
    elsewhere. Registry: `gone-state` in src/lib/ui/topics/empty.ts. */
export interface GoneStateProps extends HTMLAttributes<HTMLDivElement> {
  /** Why it is gone; it chooses the icon. */
  reason?: 'broken-link' | 'deleted' | 'ended';
  layout?: 'stack' | 'row';
  /** When or why, in a line under the message (12.12에 지워졌습니다). */
  cause?: ReactNode;
  /** The way elsewhere, usually a secondary `Button` of size `s` with the arrow-left icon (도면 목록으로). */
  action?: ReactNode;
  /** The line: what is gone. */
  children?: ReactNode;
}

export function GoneState({
  reason = 'broken-link',
  layout = 'stack',
  cause,
  action,
  children,
  className,
  ...rest
}: GoneStateProps) {
  return (
    <div
      className={cx('ui-gone-state ui-empty-state', className)}
      {...dataProps({ reason, layout })}
      {...rest}
    >
      <span className="ui-empty-state__icon">{uiIcon(SIGN[reason])}</span>
      <div className="ui-empty-state__body">
        <p className="ui-empty-state__text">{children}</p>
        {cause !== undefined && <p className="ui-empty-state__note">{cause}</p>}
        {action !== undefined && <div className="ui-empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
