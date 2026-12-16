import {
  useCallback,
  useLayoutEffect,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type Ref,
} from 'react';
import '../../lib/layout/layout.css';
import { Layout } from '../../lib/layout/layout';
import { cx, passRef } from '../../lib/ui/react';

/** One page of the bar: its name, and the props of its own dot (a button): `onClick` to go there, `aria-*`, `data-*`
    (the templates' `data-go`, where a template's furniture writes a page's `id`) and the rest are written on it. A
    bare string is a page with only a name. The dot is named by the page's name, also where the bar shows only the
    current one, and the current dot is `aria-current="step"`. */
export interface LayoutStepsPage extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'name'
> {
  name: string;
  [data: `data-${string}`]: string | number | boolean | undefined;
}

/** A group of pages under one name (사업 개요, 계획). */
export interface LayoutStepsGroup {
  name: string;
  pages: (string | LayoutStepsPage)[];
}

/** 단계 막대 (Step bar): where in the document this page is, at the top right of a page; the group names, a dot per
    page under them, the current dot in the accent colour, a line through the dots inked up to it. Registry: `steps`
    in src/lib/catalog/layout/furniture.ts, drawn by `Layout.page` as part of a page's furniture. A part of a page:
    `LayoutPage` places it (its `steps`), and the page's `frame` and `mode` set its place and colours, so it takes
    neither (ADR-005). The line is laid through the dots by `Layout.track` once the bar is in the document, again when
    the current page or the pages change and when the fonts have come. */
export interface LayoutStepsProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** `current` names only the current page (a long document); `all` names every page on hover. */
  names?: 'all' | 'current';
  /** The groups, in order. */
  groups: LayoutStepsGroup[];
  /** The current page: [group, page in that group], from 0. The pages before it are done. */
  at?: [number, number];
  ref?: Ref<HTMLElement>;
}

export function LayoutSteps({
  names = 'all',
  groups,
  at = [0, 0],
  className,
  ref,
  ...rest
}: LayoutStepsProps) {
  const nav = useRef<HTMLElement | null>(null);
  const [g, p] = at;
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    let live = true;
    const lay = () => {
      if (!live) return;
      /* the page is what the bar is scaled with; a bar on its own is measured against its parent */
      const page = el.closest<HTMLElement>('.layout-page') ?? el.parentElement;
      if (page) Layout.track(page);
    };
    lay();
    document.fonts?.ready.then(lay);
    /* a bar shown after it was drawn hidden, or whose words change width */
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(lay);
    seen?.observe(el);
    return () => {
      live = false;
      seen?.disconnect();
    };
  }, [groups, g, p, names]);
  const setNav = useCallback(
    (el: HTMLElement | null) => {
      nav.current = el;
      const off = passRef(ref, el);
      return () => {
        nav.current = null;
        off();
      };
    },
    [ref],
  );
  return (
    <nav
      ref={setNav}
      className={cx('layout-steps', className)}
      data-names={names === 'current' ? names : undefined}
      {...rest}
    >
      <div className="layout-steps__track">
        <b></b>
      </div>
      {groups.map((group, gi) => (
        <div key={gi} className="layout-steps__group" data-state={gi === g ? 'current' : undefined}>
          <span className="layout-steps__name">{group.name}</span>
          <div className="layout-steps__items">
            {group.pages.map((page, pi) => {
              const {
                name,
                className: own,
                ...props
              } = typeof page === 'string' ? ({ name: page } as LayoutStepsPage) : page;
              const state =
                gi === g && pi === p
                  ? 'current'
                  : gi < g || (gi === g && pi < p)
                    ? 'done'
                    : undefined;
              return (
                <button
                  key={pi}
                  type="button"
                  {...props}
                  className={cx('layout-steps__item', own)}
                  data-state={state}
                  aria-label={name}
                  aria-current={state === 'current' ? 'step' : undefined}
                >
                  <i></i>
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
