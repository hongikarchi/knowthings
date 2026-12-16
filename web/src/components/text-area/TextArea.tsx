import {
  useState,
  type ChangeEvent,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 텍스트 에어리어 (Text area): takes several lines of text, with the count of what is typed against `maxLength`.
    Registry: `text-area` in src/lib/ui/topics/form.ts. The root is a label around the textarea: `className`,
    handlers, `aria-*`, `value` and `placeholder` go to the textarea. */
export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** A shown state, for pictures; on a live screen focus comes from CSS. `error` marks the textarea invalid,
      `disabled` disables it. */
  state?: 'default' | 'focus' | 'error' | 'disabled';
  /** The name above the field. */
  label?: ReactNode;
  /** The line below the field, left of the count; with `state="error"` it says what is wrong. */
  helperText?: ReactNode;
  ref?: Ref<HTMLTextAreaElement>;
}

export function TextArea({
  state = 'default',
  label,
  helperText,
  className,
  disabled,
  rows = 2,
  maxLength,
  value,
  defaultValue,
  onChange,
  ...rest
}: TextAreaProps) {
  const [own, setOwn] = useState(String(defaultValue ?? ''));
  const typed = value !== undefined ? String(value) : own;
  const error = state === 'error';
  const max = maxLength ?? 0;
  return (
    <label className="ui-text-area" {...dataProps({ state })}>
      {label !== undefined && <span className="ui-label">{label}</span>}
      <textarea
        className={cx('ui-input', className)}
        rows={rows}
        maxLength={maxLength}
        aria-invalid={error || undefined}
        disabled={disabled || state === 'disabled'}
        value={typed}
        onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
          if (value === undefined) setOwn(e.target.value);
          onChange?.(e);
        }}
        {...rest}
      />
      <span className="ui-text-area__foot">
        <span className="ui-help" {...(error ? { 'data-tone': 'error' } : {})}>
          {helperText}
        </span>
        {max > 0 && (
          <span className="ui-text-area__count" data-over={String(typed.length >= max)}>
            {`${typed.length} / ${max}`}
          </span>
        )}
      </span>
    </label>
  );
}
