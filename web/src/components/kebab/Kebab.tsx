import type { ComponentPropsWithRef } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/menu-icons.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 케밥 메뉴 (Kebab): the three vertical dots that open the actions of one row or item; give it to a DropdownMenu as
    its `trigger`. Registry: `kebab` in src/lib/ui/topics/menu-icons.ts. */
export interface KebabProps extends ComponentPropsWithRef<'button'> {
  size?: 'm' | 's';
  /** A shown state, for pictures; on a live screen hover, press and focus come from CSS. */
  state?: 'default' | 'hover' | 'pressed' | 'focus';
}

export function Kebab({
  size = 'm',
  state = 'default',
  className,
  type = 'button',
  'aria-label': label = '더 보기',
  ...rest
}: KebabProps) {
  return (
    <button
      type={type}
      className={cx('ui-kebab', className)}
      {...dataProps({ size, state })}
      aria-label={label}
      {...rest}
    >
      {uiIcon('more-vertical')}
    </button>
  );
}
