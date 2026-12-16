/* building.ts: what the drawings of the building scales (1/300 and larger) share. It sets UI.draw.building; the topic
   building draws its items with it.

     line(d, type, extra)          a path in one of LINES: the line types that carry a meaning
     hatch(material, area, scale)  a cut material: its pattern changes with the scale (HATCH)
     leaders(notes, where)         notes with their leaders, each given a place by rules.ts; throws when none fits
     layer(id, svg, on)            a part of a drawing that can be switched; LAYERS says what is on from the start
     switchLayer(root, id, on)     switches it in a drawing on the page
     offNote(id, x, y)             words beside the key that show, on the screen only, while the part is switched off
     detail(scale, o)              the neutral sample: a floor slab, an outer wall and the ground

   Pens here are fixed on the paper: a cut is as heavy at 1/5 as at 1/100, so the pen rule of the site scales (draw.ts,
   pen) is not used. Widths and colours are roles; a dash pattern belongs to its line type and stands here. */
import { UI } from '../ui/ui';
import './draw';
import * as rules from './rules';
import type { Leader, Point, Side, Where } from './rules';

const f = UI.draw.f;

/** A line type: its width role, colour role, dash pattern (paper mm) and what it says. */
export interface LineType {
  ko: string;
  weight: string;
  colour: string;
  dash?: string;
  means: string;
}
export const LINES: Record<string, LineType> = {
  cut: { ko: '잘린 선', weight: 'cut', colour: 'build-ink', means: '자른 자리의 벽, 바닥, 지반' },
  part: { ko: '얇은 부재', weight: 'part', colour: 'build-ink', means: '잘린 철골, 유리, 판' },
  seen: {
    ko: '보이는 선',
    weight: 'seen',
    colour: 'build-ink',
    means: '자른 자리 너머로 보이는 것',
  },
  furniture: { ko: '가구', weight: 'thin', colour: 'build-ink', means: '가구, 붙박이' },
  swing: {
    ko: '여닫는 자리',
    weight: 'thin',
    colour: 'build-ink',
    dash: '0.9 0.5',
    means: '문이 열리며 지나는 자리',
  },
  context: { ko: '주변', weight: 'context', colour: 'build-grey', means: '옆 건물, 길, 포장' },
  glass: { ko: '유리', weight: 'glass', colour: 'build-glass', means: '입면에 보이는 유리' },
  site: {
    ko: '대지 경계선',
    weight: 'site',
    colour: 'build-grey',
    dash: '9 1.1 1.1 1.1 1.1 1.1',
    means: '대지의 끝',
  },
  axis: {
    ko: '중심선',
    weight: 'axis',
    colour: 'build-axis',
    dash: '6 1 1 1',
    means: '기둥 줄과 벽의 가운데',
  },
  above: {
    ko: '위에 있는 것',
    weight: 'context',
    colour: 'build-over',
    dash: '1.5 0.8',
    means: '자른 자리보다 위에 있는 보',
  },
  hidden: {
    ko: '숨은 선',
    weight: 'context',
    colour: 'build-over',
    dash: '1 0.6',
    means: '다른 것에 가려진 것',
  },
  removed: {
    ko: '철거할 것',
    weight: 'removed',
    colour: 'line-removed',
    /* short strokes with two dots between: it must read without its red */
    dash: '2.4 0.7 0.5 0.7 0.5 0.7',
    means: '지금 있지만 없앨 것',
  },
};

/** A path in a line type. */
const line = (d: string, type = 'seen', extra = ''): string => {
  const t = LINES[type]!;
  return (
    `<path class="draw-build-ln" d="${d}" style="--_w:var(--draw-weight-build-${t.weight});--_c:var(--draw-${t.colour})"` +
    `${t.dash ? ` stroke-dasharray="${t.dash}"` : ''}${extra ? ' ' + extra : ''}/>`
  );
};

const pathOf = (pts: Point[], close = true): string =>
  'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + (close ? 'Z' : '');

/** The parts of a drawing a page may switch on and off, and whether they are on from the start. What is taken down is:
    a reader who has touched nothing sees it (user, 2026-12-14). print: what a print shows of a part switched off, as the
    screen does or always the part. This word is the one place to turn it (user, 2026-12-15: as the screen). */
export const LAYERS: Record<string, { ko: string; on: boolean; print: 'screen' | 'always' }> = {
  removed: { ko: '철거할 것', on: true, print: 'screen' },
};
const layer = (id: string, svg: string, on = LAYERS[id]!.on): string =>
  `<g data-layer="${id}" data-print="${LAYERS[id]!.print}"${on ? '' : ' data-off'}>${svg}</g>`;
const offNote = (id: string, x: number, y: number): string =>
  `<text class="draw-tx draw-off-note" x="${f(x)}" y="${f(y)}">${LAYERS[id]!.print === 'always' ? '꺼짐: 인쇄에는 나옴' : '꺼짐: 인쇄에도 나오지 않음'}</text>`;
const switchLayer = (root: ParentNode, id: string, on: boolean): void =>
  root.querySelectorAll(`[data-layer="${id}"]`).forEach((g) => g.toggleAttribute('data-off', !on));

/* ---------- materials ---------- */

/** How a material is drawn per scale band, as the distance of its strokes on paper, mm. 0: a plain grey fill, since the
    pattern would close up. A scale takes the band at or above it: 1/10 that of 1/20, 1/50 that of 1/100. */
export const HATCH: Record<string, Record<number, number>> = {
  concrete: { 5: 8, 20: 7, 100: 0 },
  steel: { 5: 1.8, 20: 2.4, 100: 0 },
  insulation: { 5: 3, 20: 2, 100: 0.6 },
  earth: { 5: 8, 20: 6.5, 100: 5.2 } /* 1/100: the office drawing set's 520 in the model */,
};
const BANDS = [5, 20, 100];
export const band = (scale: number): number => BANDS.find((b) => scale <= b) ?? 100;

/** The part of a stroke inside a box, as path data; nothing when it passes by. The box keeps the strokes from running
    out of the mark; the clip path in hatch() cuts them to the area itself. */
const stroke = (a: Point, b: Point, [x0, y0, x1, y1]: [number, number, number, number]): string => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [
    [a[0], dx, x0, x1],
    [a[1], dy, y0, y1],
  ] as const) {
    if (d === 0) {
      if (p < lo || p > hi) return '';
      continue;
    }
    const [u, v] = [(lo - p) / d, (hi - p) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1
    ? pathOf(
        [
          [a[0] + dx * t0, a[1] + dy * t0],
          [a[0] + dx * t1, a[1] + dy * t1],
        ],
        false,
      )
    : '';
};

let seq = 0;
/** A material inside an area (paper mm): the fill and the strokes, without the cut line round it. */
const hatch = (material: string, pts: Point[], scale: number): string => {
  const step = HATCH[material]![band(scale)]!;
  const fill = material === 'earth' || material === 'insulation' ? 'none' : material;
  const area = `<path class="draw-build-area" data-fill="${step ? fill : 'solid'}" d="${pathOf(pts)}"/>`;
  if (!step) return area;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const limits: [number, number, number, number] = [x0, y0, x1, y1];
  let d = '';
  if (material === 'concrete') {
    /* small open triangles, scattered by a fixed rule so that a drawing comes out the same each time */
    let n = 0;
    for (let y = y0; y < y1; y += step)
      for (let x = x0; x < x1; x += step) {
        n++;
        const c: Point = [x + (step * ((n * 37) % 100)) / 100, y + (step * ((n * 61) % 100)) / 100];
        const r = 0.55 + 0.35 * (n % 3);
        const at = (k: number): Point => {
          const a = ((n * 47) % 360) * (Math.PI / 180) + (k * 2 * Math.PI) / 3;
          return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
        };
        const t = [at(0), at(1), at(2)];
        if (t.every((p) => rules.inside(p, pts))) d += pathOf(t);
      }
  } else if (material === 'steel') {
    for (let x = x0 - (y1 - y0); x < x1; x += step) d += stroke([x, y1], [x + y1 - y0, y0], limits);
  } else if (material === 'insulation') {
    /* a zigzag along the longer side */
    const tall = y1 - y0 > x1 - x0;
    const [from, to, a, b] = tall ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
    const zig: Point[] = [];
    for (let i = 0, t = from; t <= to + step; i++, t += step)
      zig.push(tall ? [i % 2 ? b : a, t] : [t, i % 2 ? b : a]);
    d = zig
      .slice(1)
      .map((p, i) => stroke(zig[i]!, p, limits))
      .join('');
  } else {
    /* earth: three short strokes one way, the next three the other way */
    for (let y = y0, j = 0; y < y1 + step; y += step * 0.5, j++)
      for (let x = x0 - step + (j % 2 ? step / 2 : 0), i = 0; x < x1 + step; x += step * 0.75, i++)
        for (const k of [0, 1, 2]) {
          const [sx, rise] = [x + k * step * 0.16, (i + j) % 2 ? step * 0.32 : -step * 0.32];
          d += stroke([sx, y], [sx + step * 0.32, y + rise], limits);
        }
  }
  const id = `draw-build-clip-${++seq}`;
  return (
    `${area}<clipPath id="${id}"><path d="${pathOf(pts)}"/></clipPath>` +
    `<path class="draw-build-hatch" clip-path="url(#${id})" d="${d}"/>`
  );
};

/* ---------- leaders ---------- */

/** One note. at: the place on the thing. end: a dot lies in a surface, a material or a room, an arrow touches an edge, a
    line or a thin part. side, level and square as in rules.ts: the words find their own place. */
export interface Note {
  at: Point;
  text: string;
  end: 'dot' | 'arrow';
  side?: Side;
  level?: boolean;
  square?: boolean;
  /** the drawer's own leader (rules.ts, Thing): how far down the words stand, 0 level; and the shelf, mm */
  rise?: number;
  shelf?: number;
}
const ARROW = { long: 1.5, half: 0.4 };
/** What words cover at a text height: a Korean letter is nearly as wide as high, a figure or a Latin letter 0.6 of it. */
const sizeOf = (text: string, em: number): [number, number] => {
  const rows = text.split('\n');
  const wide = (s: string) =>
    [...s].reduce((n, c) => n + (c > '\u10ff' ? 0.92 : c === ' ' ? 0.3 : 0.6), 0);
  return [Math.max(...rows.map(wide)) * em, (1 + 1.4 * (rows.length - 1)) * em];
};
/** One leader with its note, as rules.ts placed it. */
const leader = ({ end }: Note, { name, side, points }: Leader): string => {
  const [a, b] = [points[0]!, points[1]!];
  const way = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const tip =
    end === 'dot'
      ? `<circle class="draw-note__dot" cx="${f(a[0])}" cy="${f(a[1])}"/>`
      : `<path class="draw-note__line" d="M${ARROW.long} ${-ARROW.half}L0 0L${ARROW.long} ${ARROW.half}" transform="translate(${f(a[0])} ${f(a[1])}) rotate(${f(way)})"/>`;
  const [x, y] = points.at(-1)!;
  const k = side === 'start' ? 1 : -1;
  const rows = name.split('\n');
  const words = rows
    .map(
      (s, i) =>
        `<tspan x="${f(x + k * rules.GAP)}" dy="${i ? '1.4em' : `${f(0.34 - 0.7 * (rows.length - 1))}em`}">${s}</tspan>`,
    )
    .join('');
  return (
    `<path class="draw-note__line" d="${pathOf(points, false)}"/>${tip}` +
    `<text class="draw-tx draw-note__text" y="${f(y)}"${side === 'end' ? ' data-anchor="end"' : ''}>${words}</text>`
  );
};
/** The notes of one drawing. Each gets the place a leader of the office's shapes reaches; where there is none this
    throws, so a drawing that shows is a drawing that passes. */
const leaders = (notes: Note[], where: Where): string => {
  const em = UI.draw.role('--draw-text-note', 2.38);
  const placed = rules.place(
    notes.map((n) => ({ ...n, name: n.text, size: sizeOf(n.text, em) })),
    where,
  );
  const bad = rules.checkLeaders(placed, where.rooms);
  if (bad.length) throw new Error(bad.join('; '));
  return notes.map((n, i) => leader(n, placed[i]!)).join('');
};

/* ---------- the neutral detail ----------
   A ground floor slab, an outer wall with insulation, a panel on a steel angle, and the ground. Model mm, x to the
   right, y up from the finished floor; it is nobody's building. */
const R = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** [area, material or '', line type], the farther first */
export const DETAIL: [Point[], string, string][] = [
  [R(-620, -350, -120, -20), 'earth', ''],
  [R(-620, -500, 1200, -350), 'earth', ''],
  [R(-120, -350, 0, 900), 'insulation', 'furniture'],
  [
    [
      [0, -350],
      [1200, -350],
      [1200, -60],
      [200, -60],
      [200, 900],
      [0, 900],
    ],
    'concrete',
    'cut',
  ],
  [R(200, -60, 1200, -12), '', 'seen'],
  [R(200, -12, 1200, 0), '', 'part'],
  [R(200, 0, 213, 900), '', 'part'],
  [R(-200, 60, -170, 900), '', 'part'],
  [
    [
      [-170, 400],
      [0, 400],
      [0, 280],
      [-12, 280],
      [-12, 388],
      [-170, 388],
    ],
    'steel',
    'part',
  ],
];
export interface DetailOptions {
  /** the part shown, model mm: x0, y0, x1, y1 */
  window?: [number, number, number, number];
  /** how a shape is drawn; by default with this file's hatch and line */
  draw?: (pts: Point[], material: string, type: string) => string;
}
export const DETAIL_WINDOW: [number, number, number, number] = [-620, -500, 1200, 900];
/** The detail with the upper left corner of its window at 0, 0. at(x, y) gives a place of it on the paper. */
const detail = (scale: number, o: DetailOptions = {}) => {
  const [x0, y0, x1, y1] = o.window ?? DETAIL_WINDOW;
  const at = (x: number, y: number): Point => [(x - x0) / scale, (y1 - y) / scale];
  const draw =
    o.draw ??
    ((pts: Point[], material: string, type: string) =>
      (material
        ? hatch(material, pts, scale)
        : `<path class="draw-build-area" d="${pathOf(pts)}"/>`) +
      (type ? line(pathOf(pts), type) : ''));
  const id = `draw-build-clip-${++seq}`;
  const body =
    DETAIL.map(([pts, material, type]) =>
      draw(
        pts.map(([x, y]) => at(x, y)),
        material,
        type,
      ),
    ).join('') + draw([at(-620, -20), at(-120, -20)], '', 'cut');
  return {
    at,
    /** the materials and parts, which a leader crosses as little as it can */
    over: DETAIL.map(([pts]) => pts.map(([x, y]) => at(x, y))),
    w: (x1 - x0) / scale,
    h: (y1 - y0) / scale,
    svg:
      `<clipPath id="${id}"><rect width="${f((x1 - x0) / scale)}" height="${f((y1 - y0) / scale)}"/></clipPath>` +
      `<g clip-path="url(#${id})">${body}</g>`,
  };
};

/** The break: the drawing goes on, a piece is left out. */
const breakLine = (x0: number, x1: number, y: number): string => {
  const c = (x0 + x1) / 2;
  return line(
    `M${f(x0)} ${f(y)}H${f(c - 0.8)}L${f(c - 0.3)} ${f(y - 1.6)}L${f(c + 0.3)} ${f(y + 1.6)}L${f(c + 0.8)} ${f(y)}H${f(x1)}`,
    'furniture',
  );
};

export const building = {
  LINES,
  LAYERS,
  layer,
  switchLayer,
  offNote,
  HATCH,
  band,
  line,
  hatch,
  sizeOf,
  leaders,
  detail,
  breakLine,
  pathOf,
};
UI.draw.building = building;
UI.draw.rules = rules;
