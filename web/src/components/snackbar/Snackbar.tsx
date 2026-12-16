import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 스낵바 (Snackbar): a short message with one answer, such as 되돌리기. Registry: `snackbar` in
    src/lib/ui/topics/feedback.ts. Shown while the caller renders it, inside a `div.ui-snackbar-region` that
    feedback.css places at the bottom left of the window. With `onClose`, it leaves by itself after `duration` ms (5000, as
    UI.snackbar)
    and then calls `onClose`, so the caller stops rendering it; pressing the action calls `onAction` and closes it
    at once. Without `onClose` it stays. */
export interface SnackbarProps extends HTMLAttributes<HTMLDivElement> {
  /** Whether it carries the action button. `true` by default, as the catalogue; a message with no answer gives
      `false`. */
  hasAction?: 'true' | 'false';
  /** The message. */
  children?: ReactNode;
  /** The action button's label (되돌리기). */
  action?: ReactNode;
  onAction?: (e: MouseEvent<HTMLButtonElement>) => void;
  onClose?: () => void;
  duration?: number;
}

export function Snackbar({
  hasAction = 'true',
  children,
  action,
  onAction,
  onClose,
  duration = 5000,
  className,
  ...rest
}: SnackbarProps) {
  const [leaving, setLeaving] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;
  const timed = Boolean(onClose);
  useEffect(() => {
    if (!timed) return;
    const out = setTimeout(() => setLeaving(true), duration);
    const done = setTimeout(() => close.current?.(), duration + 200);
    return () => {
      clearTimeout(out);
      clearTimeout(done);
    };
  }, [timed, duration]);
  return (
    <div
      className={cx('ui-snackbar', leaving && 'is-leaving', className)}
      {...dataProps({ 'has-action': hasAction })}
      role="status"
      {...rest}
    >
      <span>{children}</span>
      {hasAction === 'true' && (
        <button
          type="button"
          className="ui-snackbar__action"
          onClick={(e) => {
            onAction?.(e);
            close.current?.();
          }}
        >
          {action}
        </button>
      )}
    </div>
  );
}
