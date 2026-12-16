import {
  useEffect,
  useId,
  useRef,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import { cx, dataProps } from '../../lib/ui/react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 다이얼로그 (Alert dialog): asks one short question and waits for the answer. Registry: `alert-dialog` in
    src/lib/ui/topics/feedback.ts. Open is the caller's state: `open` shows it; the answers are the caller's
    buttons in `actions` (취소 first, then the one that carries it out: a primary Button, or with `tone="danger"` a
    Button of the variant `danger-filled`; a primary left there is drawn red too), and Escape
    calls `onClose` as a 취소. A press on the scrim does nothing: it closes only by an answer. Drawn in place, a
    `<div role="alertdialog">` fixed over its own scrim (feedback.css); the focus moves to the first answer and
    stays inside, and goes back on close. */
export interface AlertDialogProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: 'danger' | 'neutral';
  open?: boolean;
  /** Escape: the same as 취소. */
  onClose?: () => void;
  /** The question. */
  title?: ReactNode;
  /** The answers: two `Button`s, 취소 and the primary. */
  actions?: ReactNode;
  /** One line under the question: what follows from the answer. */
  children?: ReactNode;
}

export function AlertDialog({
  tone = 'danger',
  open = false,
  onClose,
  title,
  actions,
  children,
  className,
  onKeyDown,
  ...rest
}: AlertDialogProps) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const textId = useId();
  useEffect(() => {
    if (!open || !box.current) return;
    const back = document.activeElement as HTMLElement | null;
    (box.current.querySelector<HTMLElement>(FOCUSABLE) ?? box.current).focus();
    return () => back?.focus?.();
  }, [open]);
  if (!open) return null;
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose?.();
    } else if (e.key === 'Tab') {
      const list = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const at = list.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && at <= 0) {
        e.preventDefault();
        list[list.length - 1]?.focus();
      } else if (!e.shiftKey && at === list.length - 1) {
        e.preventDefault();
        list[0]?.focus();
      }
    }
  };
  return (
    <>
      <div
        ref={box}
        className={cx('ui-alert-dialog ui-layer', className)}
        {...dataProps({ tone })}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={children ? textId : undefined}
        tabIndex={-1}
        onKeyDown={keys}
        {...rest}
      >
        <h2 id={titleId}>{title}</h2>
        {children && <p id={textId}>{children}</p>}
        <div className="ui-alert-dialog__foot">{actions}</div>
      </div>
      <div className="ui-alert-dialog__scrim" aria-hidden="true" />
    </>
  );
}
