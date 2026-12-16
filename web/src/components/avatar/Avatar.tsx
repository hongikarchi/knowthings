import { Children, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 아바타 (Avatar): a person as a small circle, with the first letter of their name or a person icon. Registry:
    `avatar` in src/lib/ui/topics/basics.ts. The letter alone does not name the person: beside a name it is a
    picture; alone, give it `aria-label` (and `role="img"`) with the full name. */
export interface AvatarProps extends HTMLAttributes<HTMLSpanElement> {
  /** `icon` draws a person icon in place of the letter. */
  type?: 'initial' | 'icon';
  size?: 'm' | 's' | 'l';
  /** `online` adds the dot of someone connected now. */
  status?: 'none' | 'online';
  /** The first letter of the name (김). */
  children?: ReactNode;
}

export function Avatar({
  type = 'initial',
  size = 'm',
  status = 'none',
  children,
  className,
  ...rest
}: AvatarProps) {
  return (
    <span className={cx('ui-avatar', className)} {...dataProps({ type, size, status })} {...rest}>
      {type === 'icon' ? uiIcon('user') : children}
    </span>
  );
}

/** Who is on a thing, in a place too small for names (a table's cell, a card): the first faces lying over each other and
    how many more. Where there is room use PersonGroup, which keeps every name. Named by everyone in it. */
export interface AvatarGroupProps extends HTMLAttributes<HTMLSpanElement> {
  /** Everyone's name, in order: what a screen reader hears and what the pointer shows. */
  names: string[];
  /** How many faces are drawn before +n; 3 by default. */
  max?: number;
  /** The faces: Avatars of one size, in the order of `names`. */
  children?: ReactNode;
}

export function AvatarGroup({ names, max = 3, children, className, ...rest }: AvatarGroupProps) {
  const faces = Children.toArray(children);
  const more = Math.max(names.length, faces.length) - max;
  const all = names.join(', ');
  return (
    <span
      className={cx('ui-avatar-group', className)}
      role="img"
      aria-label={all}
      title={all}
      {...rest}
    >
      {faces.slice(0, max)}
      {more > 0 && <span className="ui-avatar-group__more">{`+${more}`}</span>}
    </span>
  );
}
