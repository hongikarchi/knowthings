import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

const signs: Record<string, string> = { error: 'alert', success: 'check' };

/** 인라인 오류 (Inline error): the line under a field that says what is wrong, right, or wanted. Registry:
    `inline-error` in src/lib/ui/topics/feedback.ts. An error and a success carry their sign; a hint has none.
    Point the field's `aria-describedby` at its `id`, and set the field's `aria-invalid` on an error. */
export interface InlineErrorProps extends HTMLAttributes<HTMLSpanElement> {
  type?: 'error' | 'success' | 'hint';
  /** The message. */
  children?: ReactNode;
}

export function InlineError({ type = 'error', children, className, ...rest }: InlineErrorProps) {
  return (
    <span className={cx('ui-inline-error', className)} {...dataProps({ type })} {...rest}>
      {signs[type] && uiIcon(signs[type], 's')}
      {children}
    </span>
  );
}
