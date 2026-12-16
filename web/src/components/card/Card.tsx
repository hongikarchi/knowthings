import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 카드 (Card): a picture and words held as one thing. Registry: `card` in src/lib/ui/topics/basics.ts. */
export interface CardProps extends HTMLAttributes<HTMLElement> {
  layout?: 'horizontal' | 'vertical';
  /** A shown state, for pictures; `selected` is also the live chosen card (a chosen preset). */
  state?: 'default' | 'hover' | 'selected';
  /** The picture, in the card's picture frame; left out, the card has no frame. */
  media?: ReactNode;
  /** The words under the title. It may hold controls (a row of buttons, a link): they lie above the card's link
      and press on their own, while a press on the rest of the card opens `href`. */
  meta?: ReactNode;
  /** Where the card goes: the title is a link that covers the whole card. Left out, the title is plain text. */
  href?: string;
  /** The card's one action, in its corner: a button part (an icon-only ghost `Button`, a `Kebab`), given whole.
      The corner is a container, so the card never draws a button around it. */
  action?: ReactNode;
  /** The title. */
  children?: ReactNode;
}

export function Card({
  layout = 'horizontal',
  state = 'default',
  media,
  meta,
  href,
  action,
  children,
  className,
  ...rest
}: CardProps) {
  return (
    <article className={cx('ui-card', className)} {...dataProps({ layout, state })} {...rest}>
      {media != null && <span className="ui-card__pic">{media}</span>}
      <span className="ui-card__body">
        {href !== undefined ? (
          <a href={href} className="ui-card__title">
            {children}
          </a>
        ) : (
          <span className="ui-card__title">{children}</span>
        )}
        {meta != null && <span className="ui-card__meta">{meta}</span>}
      </span>
      {action != null && <span className="ui-card__action">{action}</span>}
    </article>
  );
}
