import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 디바이더 (Divider): a line between groups. Registry: `divider` in src/lib/ui/topics/basics.ts. */
export interface DividerProps extends HTMLAttributes<HTMLElement> {
  orientation?: 'horizontal' | 'vertical';
  /** `label` puts the children in the middle of a horizontal line (a heading of the side column). */
  type?: 'plain' | 'label';
  /** The label, for `type="label"`. The registry names no part for it. */
  children?: ReactNode;
}

export function Divider({
  orientation = 'horizontal',
  type = 'plain',
  children,
  className,
  ...rest
}: DividerProps) {
  const props = {
    className: cx('ui-divider', className),
    ...dataProps({ orientation, type }),
    ...rest,
  };
  if (orientation === 'vertical') return <i {...props} />;
  if (type === 'label')
    return (
      <div {...props} role="separator">
        {children}
      </div>
    );
  return <hr {...props} />;
}
