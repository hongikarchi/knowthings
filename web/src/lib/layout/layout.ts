/* layout.ts: puts a page together from a template and its slots, and keeps the registry of templates.
   Names no project. Needs layout.css and parts.css.

   A template (src/lib/templates/<id>.ts) registers itself:
     Layout.template({
       id        "building"                      file name; the page gets class template-<id>
       name      "건물 쪽"                         shown to people, short
       documents "both" | "a3" | "wide" | "none" which of the two source documents have this page type; none: a new page type
       frames    ["a3", "wide"]                  the frames it is built for; the first is the default
       mode      "light" | "dark" | f(frame)     the page's ground
       inset     "document"                      16:9 only: the deeper side margin of the deck's document section (schedule, tables)
       furniture false                           for a page without logo, step bar and page number (cover, closing)
       header    false | f(frame)                false for a page that places its own title (the frame draws slots.title and slots.lead otherwise)
       slots     { title: "the page's title", pictures: "2 to 5 of { src, caption }", ... }   what the page takes; English
       sample    f(frame, h) -> slots            neutral content: generic words, pictures left empty (grey boxes)
       body      f(slots, frame, h) -> html      the content area; slots are placed with h.slot(name, columns, rows, html)
       bleed     f(slots, frame, h) -> html      optional: what lies behind the whole page
       mount     f(pageElement, frame)           optional: what needs the built page (measuring, drawing)
     })

   Layout.page(id, { frame, slots, mode, furniture }) -> html of one .layout-page
   Layout.ready(root)   after pages are in the document: step-bar tracks, template mounts, parts that draw (Layout.parts)
   Layout.fit(stage)    scales the page inside a .layout-stage to the stage's box
   Layout.h             the helpers a template's body is written with (below)
   Layout.media         optional: the files a page's pictures and images stand for, by the address the page wrote
                        ({ pictures: { <src>: { small, full, big } }, other: { <src>: <src> } }). A page packed into one
                        file sets it (scripts/pack/pack.ts); h.picture and Layout.page then write the files it names.

   The browser build (src/lib/browser.ts) puts this object on window.Layout, where the templates still written in
   plain JavaScript find it. */

import { roleHost } from '../ui/role-host';

export type Frame = 'a3' | 'wide';
export type Mode = 'light' | 'dark';
/** What a template takes. Each template says in its own `slots` what every slot holds. */
export type Slots = Record<string, any>;

export interface Picture {
  src?: string;
  alt?: string;
  caption?: string;
  fit?: string | null;
  full?: string | null;
  more?: Picture[] | null;
  set?: string;
}

export interface Template {
  id: string;
  name: string;
  documents: 'both' | 'a3' | 'wide' | 'none';
  frames: Frame[];
  mode?: Mode | ((frame: Frame) => Mode);
  inset?: string;
  furniture?: false;
  header?: false | ((frame: Frame) => boolean);
  slots?: Record<string, string>;
  sample(frame: Frame, h: Helpers): Slots;
  body(s: Slots, frame: Frame, h: Helpers): string;
  bleed?(s: Slots, frame: Frame, h: Helpers): string;
  mount?(page: HTMLElement, frame: Frame): void;
}

export interface StepGroup {
  name: string;
  pages: (string | { id?: string; name?: string })[];
}

export interface Furniture {
  brand?: { ink: string; white?: string; label?: string; inset?: number; go?: string } | null;
  steps?: StepGroup[];
  at?: [number, number];
  names?: string;
  number?: string;
  back?: string | null;
  backId?: string | null;
  next?: string | null;
  nextId?: string | null;
}

export interface PageOptions {
  frame?: Frame;
  slots?: Slots;
  mode?: Mode;
  furniture?: Furniture;
}

export interface Media {
  pictures?: Record<string, { small: string; full?: string | null; big?: boolean }>;
  other?: Record<string, string>;
}

interface DrawOptions {
  theme?: string;
  label?: string;
  style?: string | null;
  length?: number;
  dot?: 'start' | 'end';
  rows?: unknown[] | null;
  scale?: number | string | boolean | null;
  north?: boolean;
  slot?: string;
  inner?: string;
}

export interface Helpers {
  esc(s: unknown): string;
  slot(
    name: string,
    cols: string | null,
    rows: string | null,
    html: string,
    o?: { cls?: string; style?: string },
  ): string;
  picture(p?: Picture, o?: { cls?: string; slot?: string; style?: string }): string;
  figure(
    p?: Picture,
    o?: { slot?: string; style?: string; mark?: number | string; kind?: string },
  ): string;
  facts(
    rows: [string, string][],
    o?: { head?: string; align?: string; rules?: string; slot?: string; key?: string },
  ): string;
  mark(
    n: number | string,
    kind?: string | null,
    color?: string | null,
    theme?: string | null,
  ): string;
  draw(kind: string, o?: DrawOptions): string;
  drawing(o?: DrawOptions): string;
  legend(
    items: [string, { kind?: string; color?: string; width?: string; style?: string }?][],
    dir?: string,
  ): string;
  words: {
    title: string;
    lead: string;
    head: string;
    name: string;
    line: string;
    caption: string;
    key: string;
    value: string;
    body(n?: number): string;
  };
  times<T>(n: number, f: (i: number) => T): T[];
  /** Added by schedule.ts and lane-graph.ts. */
  schedule?(d: any, o?: { density?: string | null; slot?: string }): string;
  laneGraph?(data: any, o?: { slot?: string }): string;
  [helper: string]: any;
}

export interface LayoutApi {
  templates: Record<string, Template>;
  order: string[];
  template(def: Template): void;
  h: Helpers;
  furniture: Furniture;
  page(id: string, o?: PageOptions): string;
  track(page: HTMLElement): void;
  fit(stage: Element): void;
  ready(root?: ParentNode | null): void;
  parts: Record<string, (el: HTMLElement) => void>;
  media: Media | null;
  /** Added by overlay.ts, deck.ts and lane-graph.ts. */
  [more: string]: any;
}

/* the UI registry (src/lib/ui/ui.ts) and the drawing system: on window in the browser build (src/lib/browser.ts);
   a React page that uses the marks imports src/lib/drawing/topics */
const ui = (): any => (globalThis as any).UI;

function esc(s: unknown): string {
  return String(s == null ? '' : s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c,
  );
}
function attrs(o: Record<string, unknown>): string {
  let s = '';
  for (const k in o) if (o[k] != null && o[k] !== false) s += ' ' + k + '="' + esc(o[k]) + '"';
  return s;
}

export const Layout = {} as LayoutApi;
const L = Layout;
L.templates = {};
L.order = [];
L.parts = {};
L.media = null;
L.template = function (def) {
  L.templates[def.id] = def;
  if (L.order.indexOf(def.id) < 0) L.order.push(def.id);
};

/* ---------- marks of the drawing system (src/lib/drawing/: draw.ts and the topics orient, marks, labels, with their
   CSS). A mark is an inline svg whose user unit is one paper mm, as on a drawing sheet,
   without the sheet's paper or sample ground. Its box in mm goes to --_vw and --_vh; parts.css turns mm into px. */
function drawn(): boolean {
  const U = ui();
  const ok = !!(U && U.draw && U.draw.mark && U.draw.key);
  if (!ok)
    console.error(
      'Layout: the drawing system is not loaded (src/lib/drawing/topics: draw.ts, orient.ts, marks.ts, labels.ts)',
    );
  return ok;
}
/* a draw/* role in mm as the page has it, else its default */
function role(n: string, d: number): number {
  try {
    const v = parseFloat(getComputedStyle(roleHost()).getPropertyValue('--draw-' + n));
    return isNaN(v) ? d : v;
  } catch {
    return d;
  }
}
function drawSvg(cls: string, kind: string, box: number[], inner: string, o: DrawOptions): string {
  const b = box.map((v) => Math.round(v * 1000) / 1000);
  return (
    '<svg class="' +
    cls +
    '"' +
    attrs({
      'data-draw': kind,
      'data-draw-theme': o.theme,
      viewBox: b.join(' '),
      overflow: 'visible',
      role: o.label != null ? 'img' : null,
      'aria-label': o.label,
      'aria-hidden': o.label != null ? null : 'true',
      style: '--_vw:' + b[2] + ';--_vh:' + b[3] + (o.style ? ';' + o.style : ''),
    }) +
    '>' +
    inner +
    '</svg>'
  );
}

/* a picture as the page wrote it, or the embedded files Layout.media gives for it */
function embedded(p: Picture): Picture {
  const m = p.src ? L.media?.pictures?.[p.src] : undefined;
  return m ? { ...p, src: m.big ? (m.full ?? m.small) : m.small, full: m.full ?? m.small } : p;
}

/* ---------- helpers for templates ---------- */
const h: Helpers = {
  esc,
  /* a place on the grid: cols and rows as grid lines, "1 / 5" = columns 1 to 4. Both are always written, so that a
     slot inside a slot never takes its parent's place by inheritance */
  slot(name, cols, rows, html, o = {}) {
    return (
      '<div class="layout-slot' +
      (o.cls ? ' ' + o.cls : '') +
      '" data-slot="' +
      name +
      '" style="--_col:' +
      (cols || '1 / -1') +
      ';--_row:' +
      (rows || '1 / -1') +
      ';' +
      (o.style || '') +
      '">' +
      html +
      '</div>'
    );
  },
  /* a picture { src, alt, fit, full, more, set }; without src a grey box. full: the larger file a deck opens when the
     picture is pressed. When it is opened, the deck pages through more (the other pictures of the same thing, not on
     the page: [{ src, alt, full }]) or, by set (a name), through the pictures of the page that share it */
  picture(p = {}, o = {}) {
    p = embedded(p);
    const more =
      p.more && p.more.length
        ? JSON.stringify(
            p.more
              .map(embedded)
              .map((m) => ({ src: m.src, alt: m.alt || m.caption || '', full: m.full })),
          )
        : null;
    return (
      '<div class="layout-picture' +
      (o.cls ? ' ' + o.cls : '') +
      '"' +
      attrs({
        'data-fit': p.fit,
        'data-slot': o.slot,
        'data-more': more,
        'data-set': p.set,
        style: o.style,
      }) +
      '>' +
      (p.src
        ? '<img src="' +
          esc(p.src) +
          '" alt="' +
          esc(p.alt || p.caption || '') +
          '"' +
          (p.full ? ' data-full="' + esc(p.full) + '"' : '') +
          '>'
        : '') +
      '</div>'
    );
  },
  /* a picture with its caption under it */
  figure(p = {}, o = {}) {
    return (
      '<figure class="layout-figure"' +
      attrs({ 'data-slot': o.slot, style: o.style }) +
      '>' +
      h.picture(p) +
      (p.caption != null
        ? '<figcaption class="layout-caption">' +
          (o.mark != null ? h.mark(o.mark, o.kind) + ' ' : '') +
          esc(p.caption) +
          '</figcaption>'
        : '') +
      '</figure>'
    );
  },
  /* the summary table: rows of [key, value]; o.head, o.align "start", o.rules "none", o.key (width of the key column) */
  facts(rows, o = {}) {
    return (
      '<dl class="layout-facts"' +
      attrs({
        'data-align': o.align,
        'data-rules': o.rules,
        'data-slot': o.slot,
        style: o.key ? '--_key:' + o.key : null,
      }) +
      '>' +
      (o.head ? '<div class="layout-facts__head">' + esc(o.head) + '</div>' : '') +
      rows
        .map(
          (r) =>
            '<div class="layout-facts__row"><dt class="layout-facts__key">' +
            esc(r[0]) +
            '</dt><dd class="layout-facts__value">' +
            esc(r[1]) +
            '</dd></div>',
        )
        .join('') +
      '</dl>'
    );
  },
  /* a numbered mark of the drawing system: kind "sequence" is the outlined sequence mark, any other the filled place
     mark; color re-points its ink; theme "deck-dark" on a dark page (a helper cannot see the page's mode) */
  mark(n, kind, color, theme) {
    if (!drawn()) return esc(n);
    const d = role('size-mark', 3.53),
      r = -d / 2;
    return drawSvg(
      'layout-mark',
      kind === 'sequence' ? 'sequence-mark' : 'place-mark',
      [r, r, d, d],
      ui().draw.mark(kind, esc(n)),
      {
        theme: theme ?? undefined,
        label: String(n),
        style: color ? '--draw-mark-ink:' + color : null,
      },
    );
  },
  /* one mark of the drawing system by name, o: { theme, style }
       "leader"  a level leader o.length mm long (80 pt), its dot at o.dot "start" | "end" (the end on the thing)
       "legend"  the drawing's key: o.rows [{ kind: fill | line | dash | mark, role | color, name }], or the sample's six
       "north-scale-pair"  north arrow and scale bar, o.scale (1200), o.north false for the bar alone */
  draw(kind, o = {}) {
    if (!drawn()) return '';
    const D = ui().draw;
    if (kind === 'north-arrow') {
      const c = role('size-north-deck', 6);
      return drawSvg(
        'layout-draw',
        kind,
        [-c / 2, -c / 2, c, c],
        D.north({ form: 'deck', letter: 'false', rotation: '0' }, 0, 0),
        o,
      );
    }
    if (kind === 'leader') {
      const len = o.length || 28.22;
      return drawSvg(
        'layout-draw',
        kind,
        [0, -1, len, 2],
        D.leader(
          { medium: 'deck' },
          [
            [0, 0],
            [len, 0],
          ],
          o.dot ? [o.dot === 'end' ? len : 0, 0] : null,
        ),
        o,
      );
    }
    if (kind === 'legend') {
      const rows = o.rows || null,
        n = rows ? rows.length : 6,
        w = Math.ceil(n / 3) * 30 - 30 + 20,
        hgt = role('size-key-pitch', 5.64) * Math.min(3, n) + role('size-swatch-h', 3.53);
      return drawSvg('layout-draw', kind, [0, 0, w, hgt], D.key({ rows: '6' }, 0, 0, rows), o);
    }
    if (kind === 'north-scale-pair') {
      const a = role('size-north-deck', 6),
        gap = role('size-pair-gap', 2.82),
        s = String(o.scale || 1200),
        bar = D.barLength(+s).mm,
        only = o.north === false;
      return drawSvg(
        'layout-draw',
        kind,
        [0, -a, (only ? 0 : a + gap) + bar, a],
        '<g ' +
          ui().attrs('north-scale-pair', { corner: 'bl', 'bar-only': String(only), scale: s }) +
          ' data-mark>' +
          (only
            ? ''
            : '<g class="draw-north-scale-pair__arrow">' +
              D.north({ form: 'deck', letter: 'false', rotation: '0' }, 0, 0) +
              '</g>') +
          '<g class="draw-north-scale-pair__bar">' +
          D.bar({ scale: s, medium: 'deck' }, 0, 0) +
          '</g></g>',
        o,
      );
    }
    console.error('Layout.h.draw: no mark named ' + kind);
    return '';
  },
  /* the place of a drawing, with the north arrow and the scale bar as one pair at its lower left; o.north false,
     o.scale false (or a scale, 1200 by default), o.theme "deck-dark" on a dark page */
  drawing(o = {}) {
    return (
      '<div class="layout-drawing"' +
      attrs({ 'data-slot': o.slot, style: o.style }) +
      '>' +
      (o.scale === false
        ? o.north === false
          ? ''
          : h.draw('north-arrow', { theme: o.theme })
        : h.draw('north-scale-pair', {
            scale: o.scale === true ? null : o.scale,
            north: o.north,
            theme: o.theme,
          })) +
      (o.inner || '') +
      '</div>'
    );
  },
  /* items of [name, { kind: "line" | "dot", color, width, style }] */
  legend(items, dir) {
    return (
      '<div class="layout-legend"' +
      attrs({ 'data-dir': dir }) +
      '>' +
      items
        .map((it) => {
          const s = it[1] || {};
          return (
            '<span class="layout-legend__item"><i class="layout-legend__swatch"' +
            attrs({
              'data-kind': s.kind,
              style:
                (s.color ? '--_c:' + s.color + ';' : '') +
                  (s.width ? '--_w:' + s.width + ';' : '') +
                  (s.style ? '--_s:' + s.style + ';' : '') || null,
            }) +
            '></i>' +
            esc(it[0]) +
            '</span>'
          );
        })
        .join('') +
      '</div>'
    );
  },
  /* neutral words for samples */
  words: {
    title: '쪽 제목',
    lead: '제목 아래 한 줄: 이 쪽이 말하는 것',
    head: '묶음 이름',
    name: '이름',
    line: '한 줄 설명',
    caption: '사진 설명',
    key: '항목',
    value: '값',
    body(n) {
      const s: string[] = [];
      for (let i = 0; i < (n || 2); i++) s.push('본문이 놓이는 자리입니다.');
      return s.join(' ');
    },
  },
  times(n, f) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(f(i));
    return out;
  },
};
L.h = h;

/* ---------- furniture ---------- */
/* f: { brand: { ink, white, label, inset }, steps: [{ name, pages: [name | { id, name }] }], at: [group, page],
        names: "current" (a long document names only the current page), number: "3/12", back: "이전", next: "다음 쪽 이름" } */
function steps(f: Furniture): string {
  if (!f.steps) return '';
  const cur = f.at || [0, 0];
  return (
    '<nav class="layout-steps"' +
    attrs({ 'data-names': f.names }) +
    '><div class="layout-steps__track"><b></b></div>' +
    f.steps
      .map(
        (g, gi) =>
          '<div class="layout-steps__group"' +
          (gi === cur[0] ? ' data-state="current"' : '') +
          '><span class="layout-steps__name">' +
          esc(g.name) +
          '</span><div class="layout-steps__items">' +
          g.pages
            .map((p, pi) => {
              const st =
                gi === cur[0] && pi === cur[1]
                  ? 'current'
                  : gi < cur[0] || (gi === cur[0] && pi < cur[1])
                    ? 'done'
                    : null;
              const page = typeof p === 'string' ? { name: p } : p;
              return (
                '<button type="button" class="layout-steps__item"' +
                attrs({
                  'data-state': st,
                  'data-go': page.id,
                  /* named also where the bar shows only the current page's name (data-names="current") */
                  'aria-label': page.name || p,
                  'aria-current': st === 'current' ? 'step' : null,
                }) +
                '><i></i><span>' +
                esc(page.name || p) +
                '</span></button>'
              );
            })
            .join('') +
          '</div></div>',
      )
      .join('') +
    '</nav>'
  );
}
function brand(f: Furniture): string {
  const b = f.brand;
  if (!b) return '';
  return (
    '<button type="button" class="layout-brand" data-slot="logo"' +
    attrs({
      'aria-label': b.label,
      'data-go': b.go,
      style: b.inset ? '--_inset:' + b.inset : null,
    }) +
    '><img class="layout-brand__ink" src="' +
    esc(b.ink) +
    '" alt=""><img class="layout-brand__white" src="' +
    esc(b.white || b.ink) +
    '" alt=""></button>'
  );
}
/* images the page writes outside its pictures (the office's mark), swapped for the files Layout.media gives */
function other(html: string): string {
  const o = L.media?.other;
  if (!o) return html;
  for (const k in o) html = html.split('src="' + esc(k) + '"').join('src="' + o[k] + '"');
  return html;
}

L.furniture = {};
L.page = function (id, o = {}) {
  const t = L.templates[id];
  if (!t) throw new Error('Layout.page: no template named ' + id);
  const frame: Frame = o.frame && t.frames.indexOf(o.frame) >= 0 ? o.frame : (t.frames[0] ?? 'a3');
  const s = o.slots || t.sample(frame, h),
    f: Furniture = { ...L.furniture, ...(o.furniture || {}) };
  const mode = o.mode || (typeof t.mode === 'function' ? t.mode(frame) : t.mode) || 'light',
    bare = t.furniture === false;
  return other(
    '<section class="layout-page template-' +
      id +
      '" data-template="' +
      id +
      '" data-frame="' +
      frame +
      '" data-mode="' +
      mode +
      '"' +
      (bare ? ' data-furniture="none"' : '') +
      (t.inset ? ' data-inset="' + t.inset + '"' : '') +
      '>' +
      (t.bleed ? '<div class="layout-bleed">' + t.bleed(s, frame, h) + '</div>' : '') +
      (bare ? '' : brand(f) + steps(f)) +
      '<div class="layout-main">' +
      ((typeof t.header === 'function' ? t.header(frame) : t.header) === false
        ? ''
        : '<header class="layout-header"><h1 class="layout-title" data-slot="title">' +
          esc(s.title) +
          '</h1>' +
          (s.lead ? '<p class="layout-lead" data-slot="lead">' + esc(s.lead) + '</p>' : '') +
          '</header>') +
      '<div class="layout-body">' +
      t.body(s, frame, h) +
      '</div></div>' +
      (bare || !f.number
        ? ''
        : '<div class="layout-page-number" data-slot="page-number">' + esc(f.number) + '</div>') +
      (f.back
        ? '<button type="button" class="layout-nav" data-dir="back"' +
          attrs({ 'data-go': f.backId }) +
          '>' +
          esc(f.back) +
          '</button>'
        : '') +
      (f.next
        ? '<button type="button" class="layout-nav" data-dir="next"' +
          attrs({ 'data-go': f.nextId }) +
          '>' +
          esc(f.next) +
          '</button>'
        : '') +
      '</section>',
  );
};

/* the track of the step bar runs from the first dot to the last; its ink part ends at the current dot */
L.track = function (page) {
  const nav = page.querySelector('.layout-steps');
  if (!nav) return;
  const dots = nav.querySelectorAll('.layout-steps__item i'),
    trk = nav.querySelector<HTMLElement>('.layout-steps__track'),
    cur = nav.querySelector('.layout-steps__item[data-state="current"] i');
  const first = dots[0],
    lastDot = dots[dots.length - 1];
  if (!first || !lastDot || !trk) return;
  const k = page.getBoundingClientRect().width / page.offsetWidth || 1,
    n = nav.getBoundingClientRect(),
    a = first.getBoundingClientRect(),
    z = lastDot.getBoundingClientRect(),
    c = (cur || first).getBoundingClientRect();
  trk.style.left = (a.left + a.width / 2 - n.left) / k + 'px';
  trk.style.top = (a.top + a.height / 2 - n.top) / k - 1 + 'px';
  trk.style.width = (z.left - a.left) / k + 'px';
  (trk.firstChild as HTMLElement).style.width = (c.left - a.left) / k + 'px';
};
L.fit = function (stage) {
  const page = stage.querySelector<HTMLElement>('.layout-page');
  if (!page) return;
  page.style.setProperty(
    '--_k',
    String(Math.min(stage.clientWidth / page.offsetWidth, stage.clientHeight / page.offsetHeight)),
  );
};
L.ready = function (rootEl) {
  (rootEl || document).querySelectorAll<HTMLElement>('.layout-page').forEach((page) => {
    L.track(page);
    const t = L.templates[page.dataset.template ?? ''];
    if (t && t.mount && !page.dataset.mounted) {
      page.dataset.mounted = '1';
      try {
        t.mount(page, page.dataset.frame as Frame);
      } catch (err) {
        console.error('mount of ' + t.id + ': ' + (err as Error).message);
      } /* one template's fault must not stop the others */
    }
    /* parts drawn once the page is in the document (data-part="<name>", Layout.parts[name]: lane-graph.ts) */
    page.querySelectorAll<HTMLElement>('[data-part]').forEach((el) => {
      const fn = L.parts[el.dataset.part ?? ''];
      if (fn && !el.dataset.drawn) {
        el.dataset.drawn = '1';
        try {
          fn(el);
        } catch (err) {
          console.error('part ' + el.dataset.part + ': ' + (err as Error).message);
        }
      }
    });
  });
};
