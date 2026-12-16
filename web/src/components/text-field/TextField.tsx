import type { InputHTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 텍스트 필드 (Text field): takes one line of text. Registry: `text-field` in src/lib/ui/topics/form.ts.
    The root is a label around the input: `className`, handlers, `aria-*`, `value` and `placeholder` go to the input. */
export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  /** A shown state, for pictures; on a live screen hover and focus come from CSS. `error` marks the input invalid,
      `disabled` and `readonly` set the input's own. */
  state?: 'default' | 'hover' | 'focus' | 'error' | 'disabled' | 'readonly';
  /** The name above the field. */
  label?: ReactNode;
  /** The line below the field; with `state="error"` it says what is wrong. */
  helperText?: ReactNode;
}

export function TextField({
  state = 'default',
  label,
  helperText,
  className,
  disabled,
  readOnly,
  type = 'text',
  ...rest
}: TextFieldProps) {
  const error = state === 'error';
  return (
    <label className="ui-text-field" {...dataProps({ state })}>
      {label !== undefined && <span className="ui-label">{label}</span>}
      <input
        className={cx('ui-input', className)}
        type={type}
        disabled={disabled || state === 'disabled'}
        readOnly={readOnly || state === 'readonly'}
        aria-invalid={error || undefined}
        {...rest}
      />
      {helperText !== undefined && (
        <span className="ui-help" {...(error ? { 'data-tone': 'error' } : {})}>
          {error && uiIcon('alert', 's')}
          {helperText}
        </span>
      )}
    </label>
  );
}
