import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/empty.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 권한 요청 화면 (Permission request): nothing can be shown without a permission; it says why first, then asks.
    Registry: `permission-request` in src/lib/ui/topics/empty.ts. After a refusal (`state="denied"`) the line says
    so, `reason` says where it can be turned on again, and the action opens the settings. */
export interface PermissionRequestProps extends HTMLAttributes<HTMLDivElement> {
  layout?: 'row' | 'stack';
  /** `denied`: asked before and refused. */
  state?: 'default' | 'denied';
  /** The line under the message: why, or where to turn it on again. */
  reason?: ReactNode;
  /** The one action: a primary `Button` of size `s` that asks (위치 허용), or a secondary one to the settings. */
  action?: ReactNode;
  /** The line: what the permission is for. */
  children?: ReactNode;
  /** The icon of the permission, by its name in src/lib/ui/icons.ts: `pin` (location) unless given. */
  glyph?: string;
}

export function PermissionRequest({
  layout = 'row',
  state = 'default',
  reason,
  action,
  children,
  glyph = 'pin',
  className,
  ...rest
}: PermissionRequestProps) {
  return (
    <div
      className={cx('ui-permission-request ui-empty-state', className)}
      {...dataProps({ layout, state })}
      {...rest}
    >
      <span className="ui-empty-state__icon">{uiIcon(glyph)}</span>
      <div className="ui-empty-state__body">
        <p className="ui-empty-state__text">{children}</p>
        {reason !== undefined && <p className="ui-empty-state__note">{reason}</p>}
        {action !== undefined && <div className="ui-empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
