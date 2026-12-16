import type { AnchorHTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 링크 (Link): goes somewhere else. Registry: `link` in src/lib/ui/topics/basics.ts. */
export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'type'> {
  /** The catalogue's kind of link; external and standalone draw their arrow. The anchor's own `type` is not used. */
  type?: 'inline' | 'external' | 'standalone';
  /** A shown state, for pictures; on a live screen hover, visited and focus come from CSS. */
  state?: 'default' | 'hover' | 'visited' | 'focus';
  /** The label. The registry names no part for it. */
  children?: ReactNode;
}

const arrows: Record<string, string> = { external: 'arrow-up-right', standalone: 'arrow-right' };

export function Link({
  type = 'inline',
  state = 'default',
  children,
  className,
  ...rest
}: LinkProps) {
  const arrow = arrows[type];
  return (
    <a className={cx('ui-link', className)} {...dataProps({ type, state })} {...rest}>
      {children}
      {arrow && uiIcon(arrow, 's')}
    </a>
  );
}
