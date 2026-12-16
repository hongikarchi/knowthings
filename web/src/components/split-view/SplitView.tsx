import {
  createElement,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/layout.css';
import { wireDivider } from '../../lib/ui/divider';
import { cx, dataProps } from '../../lib/ui/react';

/** 스플릿 뷰 (Split view): a wide screen in two panes side by side, each scrolling on its own, with one bar over both.
    One pane is the narrow one (`narrow`): it is `width` wide and gives way first, down to `least`, while the other
    keeps `otherLeast`; `narrow="none"` gives both the same. With `resizable="true"` the bar between them is dragged or
    moved with the arrow keys; Home is the pane's own width, End its widest.
    On a phone one pane is seen at a time, the one `show` names; the page puts a BackNavigation in it.
    It fills what holds it: put alone in an AppFrame's screen it runs to the edges and the screen holds still.
    Registry: `split-view` in src/lib/ui/topics/layout.ts. */
export interface SplitViewProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Which pane is the narrow one. */
  narrow?: 'start' | 'end' | 'none';
  /** Whether the bar between the panes is moved. Not with `narrow="none"`. */
  resizable?: 'false' | 'true';
  /** Which form is drawn: `auto` (the default) is one pane below `--screen-pc-from`, two from it up. */
  form?: 'auto' | 'pc' | 'phone';
  /** The pane seen on a phone. */
  show?: 'start' | 'end';
  /** The narrow pane's width in pixels, 480 by default. Moved by the user, it is kept here until this changes. */
  width?: number;
  /** The narrow pane is never narrower than this. */
  least?: number;
  /** Nor wider than this, when it is moved. */
  most?: number;
  /** The other pane keeps this much as long as the narrow one can still give way. */
  otherLeast?: number;
  /** Called with the new width when a move is over, so the page can keep it. */
  onWidthChange?: (width: number) => void;
  /** What a screen reader calls the bar between the panes. */
  dividerLabel?: string;
  /** The bar over both panes: what the screen is, its tabs (TopTabs with `panel="none"`) and its buttons (size `s`). */
  heading?: ReactNode;
  headingLevel?: 1 | 2 | 3;
  tabs?: ReactNode;
  actions?: ReactNode;
  /** The two panes: SplitPanes. */
  start?: ReactNode;
  end?: ReactNode;
}

export function SplitView({
  narrow = 'start',
  resizable = 'false',
  form = 'auto',
  show = 'start',
  width = 480,
  least = 320,
  most = 720,
  otherLeast = 384,
  onWidthChange,
  dividerLabel = '두 칸의 너비',
  heading,
  headingLevel = 2,
  tabs,
  actions,
  start,
  end,
  className,
  style,
  ...rest
}: SplitViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [asked, setAsked] = useState({ width, from: width });
  if (asked.from !== width) setAsked({ width, from: width });
  const moves = resizable === 'true' && narrow !== 'none';
  const at = Math.round(Math.max(least, Math.min(most, asked.width)));

  // the listeners are put on once; they read what is true now
  const live = useRef({ narrow, width, least, most, otherLeast, onWidthChange, moved: at });
  useEffect(() => {
    live.current = { narrow, width, least, most, otherLeast, onWidthChange, moved: at };
  });
  useEffect(() => {
    if (!moves || !bar.current) return;
    const way = narrow === 'end' ? -1 : 1;
    /** As wide as it is drawn: the window may have no room for what was asked. */
    const drawn = () =>
      root.current?.querySelector(`:scope > [data-side="${narrow}"]`)?.getBoundingClientRect()
        .width ?? live.current.moved;
    const set = (v: number) => {
      const l = live.current;
      const room = (root.current?.clientWidth ?? Infinity) - l.otherLeast;
      const to = Math.round(Math.max(l.least, Math.min(l.most, room, v)));
      l.moved = to;
      setAsked((a) => ({ ...a, width: to }));
    };
    return wireDivider(bar.current, {
      now: drawn,
      set,
      perPixel: () => way,
      step: 16 * way,
      home: () => set(live.current.width),
      end: () => set(live.current.most),
      done: () => live.current.onWidthChange?.(live.current.moved),
    });
  }, [moves, narrow]);

  const barred = heading != null || tabs != null || actions != null;
  return (
    <div
      ref={root}
      className={cx('ui-split-view', className)}
      {...dataProps({ narrow, resizable, form, show })}
      style={
        {
          '--_width': `${at}px`,
          '--_least': `${least}px`,
          '--_other': `${otherLeast}px`,
          ...style,
        } as CSSProperties
      }
      {...rest}
    >
      {barred && (
        <header className="ui-split-view__bar">
          {heading != null &&
            createElement(`h${headingLevel}`, { className: 'ui-split-view__heading' }, heading)}
          {tabs != null && <div className="ui-split-view__tabs">{tabs}</div>}
          {actions != null && <div className="ui-split-view__actions">{actions}</div>}
        </header>
      )}
      {start}
      {moves && (
        <span
          ref={bar}
          className="ui-split-view__divider"
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={dividerLabel}
          aria-valuemin={least}
          aria-valuemax={most}
          aria-valuenow={at}
        />
      )}
      {end}
    </div>
  );
}

/** One pane of a SplitView: a head and a foot that stay, and what is between them, which scrolls. Name it with
    `aria-label`. A DetailPanel may be its whole content: it then has its own head and foot. */
export interface SplitPaneProps extends HTMLAttributes<HTMLElement> {
  side: 'start' | 'end';
  /** Stays at the top: the pane's name, a search field, a BackNavigation on a phone. */
  head?: ReactNode;
  /** Stays at the bottom: a CommentBox, buttons. */
  foot?: ReactNode;
}

export function SplitPane({ side, head, foot, children, className, ...rest }: SplitPaneProps) {
  return (
    <section className={cx('ui-split-view__pane', className)} data-side={side} {...rest}>
      {head != null && <header className="ui-split-view__head">{head}</header>}
      <div className="ui-split-view__body">{children}</div>
      {foot != null && <footer className="ui-split-view__foot">{foot}</footer>}
    </section>
  );
}
