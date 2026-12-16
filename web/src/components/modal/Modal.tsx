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
import { Button } from '../button/Button';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 모달 (Modal): holds the screen back for one task. Registry: `modal` in src/lib/ui/topics/feedback.ts.
    Open is the caller's state: `open` shows it, `onClose` is called by the close button, the scrim and Escape.
    It is drawn in place, not in a portal: a `<div role="dialog">` fixed to the middle of the window over its own
    scrim (feedback.css). On open the focus moves to the first control of the body and stays inside (Tab wraps);
    on close it goes back to where it was. */
export interface ModalProps extends HTMLAttributes<HTMLDivElement> {
  /** `l` holds a diff: two right-hand columns of the frame wide. */
  size?: 'm' | 's' | 'l';
  open?: boolean;
  onClose?: () => void;
  /** The title, in the head beside the close button. */
  header?: ReactNode;
  /** The answers, usually a secondary and a primary `Button`, at the right of the foot. */
  footer?: ReactNode;
  /** The body. */
  children?: ReactNode;
}

export function Modal({
  size = 'm',
  open = false,
  onClose,
  header,
  footer,
  children,
  className,
  onKeyDown,
  ...rest
}: ModalProps) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open || !box.current) return;
    const back = document.activeElement as HTMLElement | null;
    const first = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].find(
      (el) => !el.closest('.ui-modal__head'),
    );
    (first ?? box.current).focus();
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
        className={cx('ui-modal ui-layer', className)}
        {...dataProps({ size })}
        role="dialog"
        aria-modal="true"
        aria-labelledby={header ? titleId : undefined}
        tabIndex={-1}
        onKeyDown={keys}
        {...rest}
      >
        <header className="ui-modal__head">
          <h2 id={titleId}>{header}</h2>
          <Button
            variant="ghost"
            size="s"
            icon="only"
            iconContent={uiIcon('close')}
            aria-label="닫기"
            onClick={onClose}
          />
        </header>
        <div className="ui-modal__body">{children}</div>
        {footer && <footer className="ui-modal__foot">{footer}</footer>}
      </div>
      <div className="ui-modal__scrim" aria-hidden="true" onClick={onClose} />
    </>
  );
}
