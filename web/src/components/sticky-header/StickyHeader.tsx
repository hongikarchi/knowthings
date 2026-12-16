import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/navigation.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 스티키 헤더 (Sticky header): the title and tools that stay at the top of a pane while it scrolls; once the pane has
    moved under it, a hairline. Registry: `sticky-header` in src/lib/ui/topics/navigation.ts. */
export interface StickyHeaderProps extends HTMLAttributes<HTMLElement> {
  /** Whether the pane has moved under it. Given, it is fixed (a picture); left out, the header follows the scroll of
      the nearest pane that scrolls. */
  scrolled?: 'false' | 'true';
  /** The tools at the end of the row (a search or a menu button). */
  action?: ReactNode;
  /** The title. */
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
}

/** The nearest ancestor that scrolls vertically. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let box = el.parentElement; box; box = box.parentElement)
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  return null;
}

export function StickyHeader({
  scrolled,
  action,
  children,
  className,
  ref,
  ...rest
}: StickyHeaderProps) {
  const own = useRef<HTMLElement | null>(null);
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (scrolled !== undefined || !own.current) return;
    const box = scrollParent(own.current);
    if (!box) return;
    const sync = () => setMoved(box.scrollTop > 0);
    sync();
    box.addEventListener('scroll', sync, { passive: true });
    return () => box.removeEventListener('scroll', sync);
  }, [scrolled]);
  return (
    <header
      ref={(el) => {
        own.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
      }}
      className={cx('ui-sticky-header', className)}
      {...dataProps({ scrolled: scrolled ?? String(moved) })}
      {...rest}
    >
      <b className="ui-sticky-header__title">{children}</b>
      {action}
    </header>
  );
}
