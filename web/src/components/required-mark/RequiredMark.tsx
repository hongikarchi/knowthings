import type { HTMLAttributes } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/indicators.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 필수 표시 (Required mark): the asterisk or the word 필수 after a field's label, telling before anything is typed
    that the field must be filled. Registry: `required-mark` in src/lib/ui/topics/indicators.ts. It goes inside the
    label (`span.ui-label`); the input itself still needs `required` (or `aria-required`), which is what a screen
    reader announces. */
export interface RequiredMarkProps extends HTMLAttributes<HTMLElement> {
  /** `asterisk` is an `abbr` explained by its title; `word` writes 필수. */
  type?: 'asterisk' | 'word';
}

export function RequiredMark({ type = 'asterisk', className, ...rest }: RequiredMarkProps) {
  const cls = cx('ui-required-mark', className);
  return type === 'word' ? (
    <span className={cls} {...dataProps({ type })} {...rest}>
      필수
    </span>
  ) : (
    <abbr className={cls} {...dataProps({ type })} title="꼭 넣어야 함" {...rest}>
      *
    </abbr>
  );
}
