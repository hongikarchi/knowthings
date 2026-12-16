import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

const signs: Record<string, string> = { success: 'check', danger: 'alert' };

/** 토스트 (Toast): one message that tells a result for a moment. Registry: `toast` in
    src/lib/ui/topics/feedback.ts. Shown while the caller renders it; feedback.css places it at the bottom
    middle of the window. With `onClose`, it leaves by itself after `duration` ms (2400, as UI.toast) and then
    calls `onClose`, so the caller stops rendering it; without `onClose` it stays. */
export interface ToastProps extends HTMLAttributes<HTMLDivElement> {
  type?: 'neutral' | 'success' | 'danger';
  /** The message. */
  children?: ReactNode;
  onClose?: () => void;
  duration?: number;
}

export function Toast({
  type = 'neutral',
  children,
  onClose,
  duration = 2400,
  className,
  ...rest
}: ToastProps) {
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
      className={cx('ui-toast', leaving && 'is-leaving', className)}
      {...dataProps({ type })}
      role="status"
      {...rest}
    >
      {signs[type] && uiIcon(signs[type])}
      <span>{children}</span>
    </div>
  );
}
