import {
  useId,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/login.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 비밀번호 필드 (Password field): takes a password hidden, with an eye that shows it. Registry: `password-field` in
    src/lib/ui/topics/login.ts. `className`, `ref`, handlers, `aria-*` and `value` go to the input. While Caps Lock
    is on, the help line says so. */
export interface PasswordFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Whether what is typed shows. Given, it is controlled; left out, the field keeps its own state. */
  visible?: 'false' | 'true';
  /** The first value of `visible` when the field keeps its own state. */
  defaultVisible?: 'false' | 'true';
  /** Called with the new value when the eye is pressed. */
  onVisibleChange?: (visible: 'false' | 'true') => void;
  /** A shown state, for pictures; on a live screen focus comes from CSS. `error` marks the input invalid,
      `disabled` disables the input and the eye. */
  state?: 'default' | 'focus' | 'error' | 'disabled';
  /** The name above the field. */
  label?: ReactNode;
  /** The line below the field; with `state="error"` it says what is wrong. */
  helperText?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

export function PasswordField({
  visible,
  defaultVisible = 'false',
  onVisibleChange,
  state = 'default',
  label = '비밀번호',
  helperText,
  className,
  id,
  disabled,
  onKeyDown,
  onKeyUp,
  ...rest
}: PasswordFieldProps) {
  const own = useId();
  const inputId = id ?? own;
  const [ownVisible, setOwnVisible] = useState(defaultVisible);
  const [caps, setCaps] = useState(false);
  const shown = (visible ?? ownVisible) === 'true';
  const error = state === 'error';
  const off = disabled || state === 'disabled';
  const toggle = () => {
    const next = shown ? 'false' : 'true';
    if (visible === undefined) setOwnVisible(next);
    onVisibleChange?.(next);
  };
  const capsLock = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.getModifierState) setCaps(e.getModifierState('CapsLock'));
  };
  return (
    <div className="ui-password-field" {...dataProps({ visible: String(shown), state })}>
      {label !== undefined && (
        <label className="ui-label" htmlFor={inputId}>
          {label}
        </label>
      )}
      <span className="ui-password-field__box">
        <input
          className={cx('ui-input ui-password-field__input', className)}
          id={inputId}
          type={shown ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error || undefined}
          {...(state === 'focus' ? { 'data-state': 'focus' } : {})}
          disabled={off}
          onKeyDown={(e) => {
            capsLock(e);
            onKeyDown?.(e);
          }}
          onKeyUp={(e) => {
            capsLock(e);
            onKeyUp?.(e);
          }}
          {...rest}
        />
        <button
          type="button"
          className="ui-password-field__toggle"
          aria-label="비밀번호 보기"
          aria-pressed={shown}
          disabled={off}
          onClick={toggle}
        >
          {uiIcon(shown ? 'eye-off' : 'eye')}
        </button>
      </span>
      {helperText !== undefined && (
        <span
          className="ui-help"
          {...(error ? { 'data-tone': 'error' } : {})}
          {...(caps ? { 'data-caps': 'true' } : {})}
          aria-live="polite"
        >
          {(error || caps) && uiIcon('alert', 's')}
          {caps ? 'Caps Lock이 켜져 있습니다' : helperText}
        </span>
      )}
    </div>
  );
}
