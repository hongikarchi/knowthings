import {
  useEffect,
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 팝오버 (Popover): a small panel beside what opened it, with things to press inside; the screen behind stays
    usable. Registry: `popover` in src/lib/ui/topics/feedback.ts. It sits in a `PopoverAnchor` after the button
    that opens it, under it or (`side="top"`) above it, lined up with the opener's start edge, or its end edge with
    `data-align="end"` (for a button at the end of a row). It opens in the top layer, placed by the opener, so a
    frame that scrolls or clips around it (a table's frame) does not cut it. Open is the caller's state: `open` shows
    it; Escape, a press outside the anchor, and a scroll or resize of what is under it call `onClose` (a panel that
    stayed would part from its opener). On open the focus moves to its first control, and Escape brings it back to the
    opener. Open in server-rendered or saved HTML it stays hidden until the page's script shows it (the top layer is
    the browser's). */
export interface PopoverProps extends HTMLAttributes<HTMLDivElement> {
  side?: 'bottom' | 'top';
  open?: boolean;
  onClose?: () => void;
  /** The panel's content: a title (`ui-popover__title`) and the controls. */
  children?: ReactNode;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea';

export function Popover({
  side = 'bottom',
  open = false,
  onClose,
  children,
  className,
  onKeyDown,
  ...rest
}: PopoverProps) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  /* in the top layer: shown with the state and placed by the opener (the anchor's control that has aria-haspopup,
     else the element before the panel); on its side if there is room, else on the other; placed again when its
     content changes size. With no opener it stays in its anchor, as before the top layer. */
  useLayoutEffect(() => {
    const panel = box.current;
    if (!open || !panel?.showPopover) return;
    const opener =
      panel.parentElement?.querySelector<HTMLElement>(':scope > [aria-haspopup]') ??
      (panel.previousElementSibling as HTMLElement | null);
    if (!opener) {
      panel.removeAttribute('popover');
      return;
    }
    if (!panel.matches(':popover-open')) panel.showPopover();
    const place = () => {
      const b = opener.getBoundingClientRect(),
        r = panel.getBoundingClientRect(),
        gap = 6;
      const below = b.bottom + gap,
        above = b.top - gap - r.height;
      const fitsBelow = below + r.height <= innerHeight - 8,
        fitsAbove = above >= 8;
      const onTop = side === 'top' ? fitsAbove || !fitsBelow : !(fitsBelow || !fitsAbove);
      const left = panel.dataset.align === 'end' ? b.right - r.width : b.left;
      Object.assign(panel.style, {
        position: 'fixed',
        inset: 'auto',
        margin: '0',
        top: `${Math.max(8, onTop ? above : below)}px`,
        left: `${Math.max(8, Math.min(left, innerWidth - r.width - 8))}px`,
      });
    };
    place();
    const grew = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    grew?.observe(panel);
    return () => grew?.disconnect();
  }, [open, side]);
  useEffect(() => {
    const panel = box.current;
    if (!open || !panel) return;
    const back = document.activeElement as HTMLElement | null;
    panel.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    /* whether the focus is in the panel, kept as it moves: when the panel goes, the focus it held has already left
       the page by the time this effect is cleaned up */
    let inside = panel.contains(document.activeElement);
    const track = (e: FocusEvent) => {
      inside = panel.contains(e.target as Node);
    };
    document.addEventListener('focusin', track);
    const anchor = panel.parentElement ?? panel;
    const outside = (e: PointerEvent) => {
      if (!anchor.contains(e.target as Node)) close.current?.();
    };
    /* what is under it moves: a frame that holds the opener (the table's) or the page scrolls, or the window resizes;
       a scroll elsewhere (inside the panel, a log beside it) leaves it open */
    const moved = (e: Event) => {
      const t = e.target;
      if (e.type === 'resize' || t === document || (t instanceof Node && t.contains(anchor)))
        close.current?.();
    };
    document.addEventListener('pointerdown', outside);
    addEventListener('scroll', moved, true);
    addEventListener('resize', moved);
    return () => {
      document.removeEventListener('pointerdown', outside);
      removeEventListener('scroll', moved, true);
      removeEventListener('resize', moved);
      document.removeEventListener('focusin', track);
      if (inside || panel.contains(document.activeElement)) back?.focus?.({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (!e.defaultPrevented && e.key === 'Escape') {
      e.stopPropagation();
      onClose?.();
    }
  };
  return (
    <div
      ref={box}
      className={cx('ui-popover ui-float', className)}
      {...dataProps({ side })}
      role="dialog"
      popover="manual"
      onKeyDown={keys}
      {...rest}
    >
      {children}
    </div>
  );
}

/** The place a popover hangs from: the button that opens it (`aria-haspopup="dialog"`, `aria-expanded`), then the
    `Popover`. */
export function PopoverAnchor({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx('ui-popover-anchor', className)} {...rest} />;
}
