import {
  useCallback,
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/layout/layout.css';
import { Layout } from '../../lib/layout/layout';
import { cx, passRef } from '../../lib/ui/react';

/** 쪽 (Page): one sheet of a document or a deck, at its frame's fixed size, scaled as a whole to the box it stands in.
    Registry: `page` in src/lib/catalog/layout/page-frame.ts, drawn by the layout system's `Layout.page`
    (src/lib/layout/layout.ts) inside a `.layout-stage`, as here. The page carries `frame` and `mode`, so the parts
    inside it (`LayoutGrid`, `LayoutFacts`, `LayoutNumber`) follow them (ADR-005).

    The root is the stage, the box the caller places (`className`, `style`, `ref` and the rest go to it). Given no
    height of its own, the stage takes the page's proportion at its width (measured from the page before the first
    paint); given a size, it keeps it. The page is centred in it and scaled to fit by `Layout.fit`, again whenever the
    stage changes size. The
    furniture of a template's page is given as its parts and placed where `Layout.page` places it: the mark
    (`LayoutBrand`) and the step bar (`LayoutSteps`) before the title and content, the page number
    (`LayoutPageNumber`) and the page turns (`LayoutNav`) after them. A cover or closing page leaves them out. */
export interface LayoutPageProps extends HTMLAttributes<HTMLDivElement> {
  /** `a3` is the A3 landscape document (1920 x 1358), `wide` the 16:9 deck (1920 x 1080). */
  frame?: 'a3' | 'wide';
  /** `dark` gives this page alone the dark ground. */
  mode?: 'light' | 'dark';
  /** `document`: the deeper side margin of a 16:9 page that carries a document's content (a schedule, a table),
      as the layout system's templates set it. */
  inset?: 'document';
  /** The title block above the content (`LayoutHeader`); left out, the content starts at the top. */
  header?: ReactNode;
  /** A picture behind the whole page; the caller gives its shade. */
  bleed?: ReactNode;
  /** The office's mark at the top left: a `LayoutBrand`. */
  brand?: ReactNode;
  /** Where in the document the page is, at the top right: a `LayoutSteps`. */
  steps?: ReactNode;
  /** The page number at the bottom middle of an A3 page: a `LayoutPageNumber`. */
  pageNumber?: ReactNode;
  /** The turn to the page before, at the bottom left: a `LayoutNav` with `dir="back"`. */
  back?: ReactNode;
  /** The turn to the page after, at the bottom right: a `LayoutNav` (`dir="next"`). */
  next?: ReactNode;
  /** The content area: usually a `LayoutGrid` with its slots. */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export function LayoutPage({
  frame = 'a3',
  mode = 'light',
  inset,
  header,
  bleed,
  brand,
  steps,
  pageNumber,
  back,
  next,
  children,
  className,
  ref,
  ...rest
}: LayoutPageProps) {
  const stage = useRef<HTMLDivElement | null>(null);
  /* before the first paint: the proportion when the caller gave no height, then the scale and the step bar's line */
  useLayoutEffect(() => {
    const el = stage.current;
    const page = el?.querySelector<HTMLElement>('.layout-page');
    if (!el || !page) return;
    el.style.aspectRatio = '';
    if (el.clientHeight === 0) el.style.aspectRatio = `${page.offsetWidth} / ${page.offsetHeight}`;
    /* the step bar's line is laid again with every fit, as the decks do: a page first drawn hidden has none */
    const fit = () => {
      Layout.fit(el);
      Layout.track(page);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    return () => seen.disconnect();
  }, [frame]);
  const setStage = useCallback(
    (el: HTMLDivElement | null) => {
      stage.current = el;
      const off = passRef(ref, el);
      return () => {
        stage.current = null;
        off();
      };
    },
    [ref],
  );
  return (
    <div ref={setStage} className={cx('layout-stage', className)} {...rest}>
      <section className="layout-page" data-frame={frame} data-mode={mode} data-inset={inset}>
        {bleed != null && <div className="layout-bleed">{bleed}</div>}
        {brand}
        {steps}
        <div className="layout-main">
          {header}
          <div className="layout-body">{children}</div>
        </div>
        {pageNumber}
        {back}
        {next}
      </section>
    </div>
  );
}
