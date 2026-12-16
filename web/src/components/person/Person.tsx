import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 사람 (Person): a face with the name and, where it is shown, the role. `inline` is one line for a cell of a table or
    a fact; `stack` sets the name over the role beside a larger face, for the foot of a side column or the head of a
    comment. Registry: `person` in src/lib/ui/topics/basics.ts.
    `role` is the catalogue's property (whether the role shows), not the element's ARIA role, which this part does
    not take; the role's words are `roleContent`. */
export interface PersonProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'role'> {
  /** `s` is for close rows: a smaller face and the label size. */
  size?: 'm' | 's';
  /** Whether the role (`roleContent`) shows after or under the name. */
  role?: 'shown' | 'hidden';
  layout?: 'inline' | 'stack';
  /** The face: the first letter of the name by default when the name is text; a letter, or an Avatar of the
      caller's own (a picture, a status). Hidden from screen readers, as the name follows it. */
  avatar?: ReactNode;
  /** The person's role (건축가), in the quiet ink. */
  roleContent?: ReactNode;
  /** The name. */
  children?: ReactNode;
}

export function Person({
  size = 'm',
  role = 'shown',
  layout = 'inline',
  avatar,
  roleContent,
  children,
  className,
  ...rest
}: PersonProps) {
  const letter = avatar ?? (typeof children === 'string' ? children[0] : null);
  const own = typeof letter === 'object' && letter !== null;
  return (
    <span className={cx('ui-person', className)} {...dataProps({ size, role, layout })} {...rest}>
      {own ? (
        letter
      ) : (
        <span
          className="ui-avatar"
          data-size={layout === 'stack' && size === 'm' ? 'm' : 's'}
          aria-hidden="true"
        >
          {letter}
        </span>
      )}
      <span className="ui-person__text">
        <span className="ui-person__name">{children}</span>
        {role === 'shown' && roleContent != null && (
          <span className="ui-person__role">{roleContent}</span>
        )}
      </span>
    </span>
  );
}

/** Several people side by side, each face with its name: a plain row that wraps. Faces never overlap. */
export function PersonGroup({ children, className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cx('ui-person-group', className)} {...rest}>
      {children}
    </span>
  );
}
