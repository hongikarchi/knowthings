/* draw.ts: what every drawing mark shares. It sets UI.draw (../ui/ui.ts); the drawing topics import it.

     UI.draw.sheet(opts, marks)   an SVG sheet in paper mm: the mark alone, or over a few quiet lines it points at
     UI.draw.line(d, tier, extra)  a path drawn with one pen tier (cut, outline, opening, mark, ...)
     UI.draw.text(x, y, s, size, extra)  text on paper; size is a --draw-text-* role name
     UI.draw.pen(base, scale, rule)  a pen weight in mm at a scale (rule A or B, floor, cap)
     UI.draw.barLength(scale)      the round scale-bar length in m for a scale
     UI.draw.THEMES, UI.draw.GROUNDS, UI.draw.SCALES, UI.draw.PT

   One SVG user unit is one paper millimetre. Every mark is drawn at its paper size; the sheet's
   viewBox chooses how much paper the cell shows. Lines take their weight from a pen tier, scaled
   from the base 1:1200 to the sheet's scale by the pen rule, never thinner than the floor role
   nor thicker than the cap. That is for site drawings; a building drawing has its own pens (building.ts). The sample drawing names no project: a site, a plan and a section
   that could be anyone's. */
import { roleHost } from '../ui/role-host';
import { UI } from '../ui/ui';

/** A sample drawing under the marks: how it is drawn, its scale and the window on it in paper mm. */
export interface Ground {
  draw: () => string;
  scale: number;
  box: number[];
  ko: string;
}
/** What a sheet shows: the sample ground, its scale and pen rule, the window in mm, the drawing theme. */
export interface SheetOptions {
  ground?: string;
  scale?: number | string;
  rule?: string;
  view?: number[];
  theme?: string;
  label?: string;
}
/** UI.draw: the shared drawing helpers. The topics add their marks (north, bar, mark, key, leader ...) and the
    catalogue sets zoomNow for the right panel's preview. */
export interface DrawApi {
  PT: number;
  PX: number;
  BASE: number;
  SCALES: number[];
  THEMES: string[];
  GROUNDS: Record<string, Ground>;
  pen(base: number, scale?: number, rule?: string): number;
  penK(scale?: number, rule?: string): number;
  barLength(scale: number, max?: number, min?: number): { m: number; mm: number; short: boolean };
  line(d: string, tier?: string, extra?: string): string;
  text(x: number, y: number, s: string | number, size?: string, extra?: string): string;
  rect(x: number, y: number, w: number, h: number): string;
  sheet(o?: SheetOptions, marks?: string): string;
  f(n: number): number;
  /** a role's value on the page, or d where there is no page: role('--draw-text-note', 2.2) */
  role(name: string, d: number): number;
  labels: Record<string, string>;
  zoomNow?: number | string;
  lastZoom?: number;
  [more: string]: any;
}

const PT = 0.3528; /* one point in mm */
const PX = 3.7795; /* one mm in CSS px at 100 % */
const BASE = 1200; /* the pen table's base scale */
const CAP = 0.5,
  FLOOR = 0.02; /* the firm's pen limits, mm */
const SCALES = [
  5, 10, 20, 50, 100, 200, 250, 300, 800, 1000, 1100, 1200, 2000, 2800, 3000, 5000, 6000, 10000,
];
const THEMES = ['paper', 'deck-dark', 'cad'];
const BAR_M = [5, 10, 20, 50, 100, 200]; /* round lengths; 1:1200 gives 20 m as in the source */

const f = (n: number): number => Math.round(n * 100) / 100;
/* a pen at a scale: rule A thins in proportion, rule B by the square root; then floor and cap */
const pen = (base: number, scale: number = BASE, rule: string = 'B'): number => {
  const k = rule === 'A' ? BASE / scale : Math.sqrt(BASE / scale);
  return Math.min(CAP, Math.max(FLOOR, Math.round(base * k * 1000) / 1000));
};
const penK = (scale: number = BASE, rule: string = 'B'): number =>
  f(rule === 'A' ? BASE / scale : Math.sqrt(BASE / scale));
/* the longest round length whose bar is not longer than the max role (28.2 mm = 80 pt) */
/* the role values when a page is there (edits in the values panel count), else the defaults */
const role = (name: string, d: number): number => {
  try {
    const v = parseFloat(getComputedStyle(roleHost()).getPropertyValue(name));
    return isNaN(v) ? d : v;
  } catch (e) {
    return d;
  }
};
const barLength = (
  scale: number,
  max: number = role('--draw-size-bar-max', 28.2),
  min: number = role('--draw-size-bar-min', 14.1),
) => {
  const fits = BAR_M.filter((m) => (m * 1000) / scale <= max);
  const m = (fits.length ? fits[fits.length - 1] : BAR_M[0])!;
  return { m, mm: f((m * 1000) / scale), short: (m * 1000) / scale < min };
};

/* a path with a pen tier: colour role draw/line-<colour>, weight role draw/weight-<tier> */
const COLOUR: Record<string, string> = {
  cut: 'cut',
  outline: 'outline',
  opening: 'secondary',
  mark: 'secondary',
  elevation: 'outline',
  grey: 'faint',
  faint: 'faint',
  hair: 'hair',
  frame: 'cut',
  cell: 'cut',
};
const line = (d: string, tier: string = 'outline', extra: string = ''): string =>
  `<path class="draw-ln" d="${d}" style="--_w:var(--draw-weight-${tier});--_c:var(--draw-line-${COLOUR[tier] || 'outline'})"${extra ? ' ' + extra : ''}/>`;
const text = (
  x: number,
  y: number,
  s: string | number,
  size: string = 'note',
  extra: string = '',
): string =>
  `<text class="draw-tx" x="${f(x)}" y="${f(y)}" style="font-size:calc(var(--draw-text-${size}) * 1px)"${extra ? ' ' + extra : ''}>${s}</text>`;
const rect = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h${-w}z`;

/* ---------- the sample drawings, in paper mm at their own scale ---------- */

/* site, 1:1200, as a catalogue sample (issue #318): only what a mark may point at, in a few quiet lines, with no
   fills, roads or contours: the site edge and one building of four rooms. Building corners: (70,42)-(140,78). */
const site = (): string =>
  line('M34 20L176 14L184 98L40 102Z', 'grey') +
  line(rect(70, 42, 70, 36), 'grey') +
  line('M94 42V78M116 42V78M116 60H140', 'grey');

/* the plan and the section (1:300) are building drawings: samples.ts adds them */
const GROUNDS: Record<string, Ground> = {
  site: { draw: site, scale: 1200, box: [0, 0, 200, 130], ko: '배치도' },
  none: { draw: () => '', scale: 1200, box: [0, 0, 200, 130], ko: '빈 종이' },
};

/* a sheet: paper, the sample drawing, then the marks; view is the window on the paper in mm */
const sheet = (o: SheetOptions = {}, marks: string = ''): string => {
  const g = (GROUNDS[o.ground || 'site'] || GROUNDS.site)!;
  const scale = +o.scale! || g.scale,
    rule = o.rule || 'B';
  let view = o.view || g.box,
    zoomed = '';
  /* Without a zoom the sheet fits its container whole (a catalogue cell): the view, which holds
     the whole mark, is never cut; the sample ground around it is only context. With a zoom
     (UI.draw.zoomNow, the right panel's preview) the view is drawn at exactly that many times
     its paper size, and the preview scrolls if it is larger than the box. */
  const z = UI.draw.zoomNow;
  if (z) {
    const zz = z === 'fit' ? 1 : +z;
    UI.draw.lastZoom = zz;
    zoomed = ` width="${f(view[2]! * zz * PX)}" height="${f(view[3]! * zz * PX)}" data-zoom="${zz}"`;
  }
  /* the lines under the marks stay inside the view: a catalogue cell may widen the view to show the mark at its true
     size (catalog.ts), and then only paper is added round it */
  const vb = view.map(f).join(' ');
  const under = g.draw();
  const ground = under
    ? `<svg class="draw-ground" aria-hidden="true" x="${f(view[0]!)}" y="${f(view[1]!)}" width="${f(view[2]!)}" height="${f(view[3]!)}" viewBox="${vb}" overflow="hidden">${under}</svg>`
    : '';
  return `<svg class="draw-sheet${zoomed ? ' draw-sheet--zoomed' : ''}"${zoomed} data-draw-theme="${o.theme || 'paper'}" viewBox="${vb}" data-view="${vb}" preserveAspectRatio="xMidYMid meet" style="--_k:${penK(scale, rule)}" role="img" aria-label="${o.label || g.ko}">${ground}${marks}</svg>`;
};

const draw: DrawApi = {
  PT,
  PX,
  BASE,
  SCALES,
  THEMES,
  GROUNDS,
  pen,
  penK,
  barLength,
  line,
  text,
  rect,
  sheet,
  f,
  role,
  /* labels every drawing item shares, so the right panel says them the same way */
  labels: {
    theme: '도면 테마',
    paper: '밝은 종이',
    'deck-dark': '어두운 장표',
    cad: 'CAD 출력',
    medium: '쓰는 곳',
    deck: '장표',
    web: '웹',
    firm: '사무소 CAD',
    scale: '축척',
  },
};

UI.draw = draw;
