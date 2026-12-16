import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 바텀시트 (Bottom sheet): a panel that rises from the bottom of a phone screen. Registry: `bottom-sheet` in
    src/lib/ui/topics/feedback.ts. Open is the caller's state: `open` shows it, `onClose` is called by the scrim and
    Escape. It is drawn in place, not in a portal: a `<div role="dialog">` fixed to the bottom of the window over its
    own scrim (feedback.css). On open the focus moves to the first control and stays inside (Tab wraps); on close it
    goes back to where it was. `actions` holds a column of `BottomSheetOption`s; `content` holds a short text. */
export interface BottomSheetProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  type?: 'actions' | 'content';
  open?: boolean;
  onClose?: () => void;
  /** The title, under the handle; it names the dialog. (The element's own `title` tooltip is not offered.) */
  title?: ReactNode;
  /** The body: `BottomSheetOption`s for `actions`, the text for `content`. */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export function BottomSheet({
  type = 'actions',
  open = false,
  onClose,
  title,
  children,
  className,
  onKeyDown,
  ref,
  ...rest
}: BottomSheetProps) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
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
  const text = typeof children === 'string' || typeof children === 'number';
  return (
    <>
      <div
        ref={(el) => {
          // the component's own ref and the caller's, if any
          box.current = el;
          if (typeof ref === 'function') ref(el);
          else if (ref) ref.current = el;
        }}
        className={cx('ui-bottom-sheet ui-layer', className)}
        {...dataProps({ type })}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title !== undefined ? titleId : undefined}
        tabIndex={-1}
        onKeyDown={keys}
        {...rest}
      >
        <span className="ui-bottom-sheet__handle"></span>
        {title !== undefined && (
          <p className="ui-bottom-sheet__title" id={titleId}>
            {title}
          </p>
        )}
        {type === 'content' ? (
          text ? (
            <p className="ui-bottom-sheet__text">{children}</p>
          ) : (
            <div className="ui-bottom-sheet__text">{children}</div>
          )
        ) : (
          children
        )}
      </div>
      <div className="ui-bottom-sheet__scrim" aria-hidden="true" onClick={onClose} />
    </>
  );
}

/** One row of an `actions` sheet: a line icon (a name of src/lib/ui/icons.ts) and what it does. */
export interface BottomSheetOptionProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'type'
> {
  icon?: string;
  /** `danger` for an option that removes something; put it last, after a Divider. */
  tone?: 'danger';
  /** An option that is turned on and off, with a tick while it is on. */
  checked?: boolean;
  children?: ReactNode;
}

export function BottomSheetOption({
  icon,
  tone,
  checked,
  children,
  className,
  ...rest
}: BottomSheetOptionProps) {
  return (
    <button
      type="button"
      className={cx('ui-opt', className)}
      {...(tone ? { 'data-tone': tone } : {})}
      {...(checked === undefined ? {} : { role: 'checkbox', 'aria-checked': checked })}
      {...rest}
    >
      {icon && uiIcon(icon)}
      {children}
    </button>
  );
}
