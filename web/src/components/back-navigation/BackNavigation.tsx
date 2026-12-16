import type { ButtonHTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/navigation.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

const glyphs = { arrow: 'arrow-left', 'arrow-label': 'chevron-left', close: 'close' } as const;

/** 뒤로 가기 (Back navigation): goes back one step from a screen entered from another. Registry: `back-navigation`
    in src/lib/ui/topics/navigation.ts. `type` is the catalogue's (`arrow`, `arrow-label` with the name of the screen
    before, `close`); the element is always `type="button"`. Without a visible name it is called "뒤로", or "닫기"
    for `close`; give `aria-label` to say more ("도면으로 돌아가기"). */
export interface BackNavigationProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  type?: 'arrow' | 'arrow-label' | 'close';
  /** A shown state, for pictures; on a live screen hover, press and focus come from CSS. */
  state?: 'default' | 'hover' | 'pressed' | 'focus';
  /** The name of the screen before, shown with `type="arrow-label"`. */
  children?: ReactNode;
}

export function BackNavigation({
  type = 'arrow',
  state = 'default',
  children,
  className,
  ...rest
}: BackNavigationProps) {
  const named = type === 'arrow-label' && children !== undefined;
  return (
    <button
      type="button"
      className={cx('ui-back-navigation', className)}
      {...dataProps({ type, state })}
      aria-label={named ? undefined : type === 'close' ? '닫기' : '뒤로'}
      {...rest}
    >
      {uiIcon(glyphs[type])}
      {named && children}
    </button>
  );
}
