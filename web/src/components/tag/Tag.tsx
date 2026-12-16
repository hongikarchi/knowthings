import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 태그 (Tag): a kind or a state put on a thing; not pressed. Registry: `tag` in src/lib/ui/topics/basics.ts. A tag
    draws one sign at most: to change it, name it in `sign` rather than put an icon beside the label. */
export interface TagProps extends HTMLAttributes<HTMLSpanElement> {
  /** The tone; every tone but neutral carries its sign, drawn by the component (a state colour never comes alone).
      `accent` says that the thing waits for the one who is looking, and nothing else. */
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'accent';
  /** The sign before the label: `auto` is the tone's own, `none` leaves it out (and the hue with it), any other value
      is a shared icon by its name (`at-sign`, `eye`, `user`, `alert`). */
  sign?: 'auto' | 'none' | 'at-sign' | 'eye' | 'user' | 'alert' | (string & {});
  /** The label. */
  children?: ReactNode;
}

/** The sign of each tone, as the registry's tag draws it. */
const signs: Record<string, string> = {
  ok: 'check',
  warn: 'alert',
  danger: 'x-circle',
  info: 'info',
  accent: 'user',
};

export function Tag({ tone = 'neutral', sign = 'auto', children, className, ...rest }: TagProps) {
  const own = sign === 'auto';
  const drawn = own ? signs[tone] : sign === 'none' ? undefined : sign;
  return (
    <span
      className={cx('ui-tag', className)}
      {...dataProps({ tone, sign: own ? undefined : sign })}
      {...rest}
    >
      {drawn && uiIcon(drawn)}
      {children}
    </span>
  );
}
