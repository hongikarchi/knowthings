import type { CSSProperties, HTMLAttributes } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/indicators.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 값 견본 (Value swatch): one value drawn by its group, beside its name and its value. Registry: `value-swatch` in
    src/lib/ui/topics/indicators.ts. `value` is what to show, a CSS value (`#1a1a1a`, `13px`) or a role
    (`var(--space-5)`); it is set on the root as the inline custom property `--_v`, which indicators.css reads (the
    one place an inline style is right: the value is data). `kind` says how it is drawn: a colour chip, a line of
    type at the size, a bar of the length, a corner of the radius, a line of the thickness. It is hidden from a
    screen reader, since the name and the value beside it say the same; give it `aria-label` to make it an image. */
export interface ValueSwatchProps extends HTMLAttributes<HTMLSpanElement> {
  kind?: 'color' | 'type' | 'space' | 'radius' | 'line';
  size?: 'm' | 's';
  /** The value: a CSS value or `var(--role)`. */
  value: string;
}

export function ValueSwatch({
  kind = 'color',
  size = 'm',
  value,
  className,
  style,
  ...rest
}: ValueSwatchProps) {
  const named = rest['aria-label'] !== undefined;
  return (
    <span
      className={cx('ui-value-swatch', className)}
      {...dataProps({ kind, size })}
      style={{ ['--_v' as string]: value, ...style } as CSSProperties}
      role={named ? 'img' : undefined}
      aria-hidden={named ? undefined : true}
      {...rest}
    >
      <span className="ui-value-swatch__mark">{kind === 'type' ? '가Aa' : null}</span>
    </span>
  );
}
