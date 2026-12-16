/* keymap.ts: the key map of an elevation, a section and a detail (user, 2026-12-14; docs/drawing.md, "The key map"):
   a small plan at the upper right of the sheet's field that says where one is looking. It sets UI.draw.keyMap.

     place(field)              where the map stands: the same place and size on every sheet
     inTheWay(field, taken)    which parts of the drawing reach into that place, in words; [] when none does
     draw(plan, look, o)       the map with its one mark; throws, naming what is in the way, when the drawing leaves no
                               room. It is never made smaller
     read(svg, name, field)    what a drawn sheet on the page really shows, measured there
     check(sheets, field)      what is wrong with the key maps of a set, in words; [] when nothing is

   A project gives its own plan as data (KeyPlan), once for all its sheets. Lengths on the map are paper mm, the plan's
   are mm in the building with y up. */
import { UI } from '../ui/ui';
import './draw';
import { building as B } from './building';
import { cadMarks as M } from './cad-marks';
import type { Box, Point } from './rules';

const f = UI.draw.f;

/** The sheet's field, inside its frame and beside its title strip, paper mm. */
export interface Field {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** The plan the map shows. */
export interface KeyPlan {
  /** the outline of each part of the building */
  building: Point[][];
  site?: Point[];
  /** the houses next door; what runs past the map is cut off */
  neighbours?: Point[][];
  /** lines next door that are not closed: lots and streets, as cut from a larger map (the drawing set's key map) */
  lines?: Point[][];
  /** how far the plan is turned on its own sheet from these coordinates, degrees clockwise: the map lies the same way */
  turn?: number;
  /** where north is, degrees clockwise from y */
  north: number;
  /** left out, the largest round scale that leaves room for the marks round the building */
  scale?: number;
  /** what the map shows, as the office's drawing set gives it: a window on the plan [x0, x1, y0, y1], its middle in
      the map's middle, at `scale` (left out, the scale that fills the map with it); what runs past is cut off */
  seen?: [number, number, number, number];
}
/** What the sheet shows. look: the direction one looks in, as a vector in the plan. */
export type Looking =
  | { kind: 'elevation'; faces: [Point, Point][]; look: Point }
  | { kind: 'section'; line: [Point, Point]; look: Point; name: string; sheet: string }
  /** along: the direction of the cut the detail is taken on */
  | { kind: 'detail'; at: Point; along: Point };
/** One part of the drawing on the sheet: what it is called and what it covers. */
export interface Taken {
  name: string;
  box: Box;
}
/** A sheet as it is drawn: its map, and the marks and lines found in the map's place. */
export interface Seen {
  name: string;
  map: Box | null;
  inside: string[];
}

/** the map, mm, and how far its upper right corner stands inside the field (the user's numbers) */
export const SIZE = { w: 52, h: 41, inset: 5 };
/** the words KEY MAP stand under it, in this much more height */
const WORDS = 4.5;
/** round the building, for the marks */
const PAD = 8;
const SCALES = [100, 200, 250, 300, 500, 600, 1000, 1200, 2000, 3000, 5000, 10000];
/** the section mark against its size on the plan */
const MARK = 0.72;
/** from the building to the middle of a section mark */
const OUT = 5;
const ARROW = { gap: 1.4, head: 2.4, half: 1.3, stem: 3 };
const DETAIL = { r: 4.4, cut: 6.8 };
const NORTH: Point = [5, 6.2];
/** the site line: the strokes of the plan's (building.ts, LINES.site), shorter */
const SITE_DASH = '2.4 0.6 0.6 0.6 0.6 0.6';

const place = (field: Field): Box => [
  field.x1 - SIZE.inset - SIZE.w,
  field.y0 + SIZE.inset,
  SIZE.w,
  SIZE.h,
];
/** the map and its words */
const covered = (field: Field): Box => {
  const [x, y, w, h] = place(field);
  return [x, y, w, h + WORDS];
};
const inTheWay = (field: Field, taken: Taken[]): string[] => {
  const [x, y, w, h] = covered(field);
  return taken.flatMap(({ name, box: [bx, by, bw, bh] }) => {
    const across = Math.min(x + w, bx + bw) - Math.max(x, bx);
    const down = Math.min(y + h, by + bh) - Math.max(y, by);
    return across > 0.01 && down > 0.01
      ? [`${name} reaches ${Math.min(across, down).toFixed(1)} mm into the place of the key map`]
      : [];
  });
};

const unit = ([x, y]: Point): Point => {
  const n = Math.hypot(x, y);
  if (!n) throw new Error('a direction on the key map has no length');
  return [x / n, y / n];
};
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
const span = (pts: Point[], along: Point): [number, number] => {
  const v = pts.map((p) => dot(p, along));
  return [Math.min(...v), Math.max(...v)];
};
/** the point that lies a along u and b along v */
const from = (u: Point, a: number, v: Point, b: number): Point => [
  u[0] * a + v[0] * b,
  u[1] * a + v[1] * b,
];

let seq = 0;
const draw = (
  plan: KeyPlan,
  look: Looking,
  { field, taken }: { field: Field; taken: Taken[] },
): string => {
  const bad = inTheWay(field, taken);
  if (bad.length)
    throw new Error(
      `no room for the key map: ${bad.join('; ')}. It keeps its size and its place on every sheet: ` +
        'move the drawing, or draw it at a smaller scale',
    );
  const [x0, y0, w, h] = place(field);
  const a = ((plan.turn ?? 0) * Math.PI) / 180;
  /* the plan turned as on its sheet, y down */
  const way = ([x, y]: Point): Point => [
    x * Math.cos(a) + y * Math.sin(a),
    x * Math.sin(a) - y * Math.cos(a),
  ];
  const sn = plan.seen;
  const outline = sn ? [way([sn[0], sn[2]]), way([sn[1], sn[3]])] : plan.building.flat().map(way);
  const [[ax, bx], [ay, by]] = [span(outline, [1, 0]), span(outline, [0, 1])];
  const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
  const site = (plan.site ?? []).map(way);
  const fits = (s: number): boolean =>
    !!sn ||
    ((bx - ax) / s + 2 * PAD <= w + 0.01 &&
      (by - ay) / s + 2 * PAD <= h + 0.01 &&
      site.every(
        ([x, y]) => Math.abs(x - mx) / s <= w / 2 - 1 && Math.abs(y - my) / s <= h / 2 - 1,
      ));
  const scale = plan.scale ?? (sn ? Math.max((bx - ax) / w, (by - ay) / h) : SCALES.find(fits));
  if (!scale || !fits(scale))
    throw new Error(
      scale
        ? `the plan does not fit the key map at 1/${scale}; leave the scale out, or take a smaller one`
        : 'the plan is too large for a key map',
    );
  const P = (p: Point): Point => {
    const [x, y] = way(p);
    return [x0 + w / 2 + (x - mx) / scale, y0 + h / 2 + (y - my) / scale];
  };
  const built = plan.building.map((r) => r.map(P));
  const path = (cls: string, d: string, more = '') =>
    `<path class="draw-key-map__${cls}" d="${d}"${more}/>`;

  let mark = '';
  if (look.kind === 'detail') {
    const [cx, cy] = P(look.at);
    const [ux, uy] = unit(way(look.along));
    const k = DETAIL.cut / 2;
    mark =
      `<circle class="draw-key-map__ring" cx="${f(cx)}" cy="${f(cy)}" r="${DETAIL.r}"/>` +
      path('view', `M${f(cx - ux * k)} ${f(cy - uy * k)}L${f(cx + ux * k)} ${f(cy + uy * k)}`);
  } else {
    const u = unit(way(look.look)); // the way one looks, and across it
    const v: Point = [-u[1], u[0]];
    const turn = (Math.atan2(u[0], -u[1]) * 180) / Math.PI; // 0 up, clockwise
    if (look.kind === 'elevation') {
      const faces = look.faces.map((s) => s.map(P));
      /* as the drawing set places it: on the line through the middle of the building, the way one looks, before the
         place where that line meets the building */
      const all = built.flat();
      const [[x0b, x1b], [y0b, y1b]] = [span(all, [1, 0]), span(all, [0, 1])];
      const mid: Point = [(x0b + x1b) / 2, (y0b + y1b) / 2];
      const hits = built.flatMap((r) =>
        r.flatMap((a, i) => {
          const b = r[(i + 1) % r.length]!;
          const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
          const den = u[0] * ey - u[1] * ex;
          if (Math.abs(den) < 1e-9) return [];
          const t = ((a[0] - mid[0]) * ey - (a[1] - mid[1]) * ex) / den;
          const k = ((a[0] - mid[0]) * u[1] - (a[1] - mid[1]) * u[0]) / den;
          return k >= 0 && k <= 1 ? [t] : [];
        }),
      );
      const near =
        dot(mid, u) + (hits.length ? Math.min(...hits) : span(faces.flat(), u)[0] - dot(mid, u));
      const [tx, ty] = from(u, near - ARROW.gap, v, dot(mid, v));
      mark =
        path('view', faces.map((s) => B.pathOf(s, false)).join('')) +
        `<g transform="translate(${f(tx)} ${f(ty)}) rotate(${f(turn)})">` +
        path('stem', `M0 ${ARROW.head}V${ARROW.head + ARROW.stem}`) +
        path('head', `M0 0L${ARROW.half} ${ARROW.head}H${-ARROW.half}Z`) +
        '</g>';
    } else {
      const [p, q] = look.line.map(P) as [Point, Point];
      const along = unit([q[0] - p[0], q[1] - p[1]]);
      if (Math.abs(dot(along, u)) > 0.01)
        throw new Error('a section looks at a right angle to its cut');
      const [s, e] = span(built.flat(), along);
      const one = (t: number, inward: 1 | -1) => {
        const [x, y] = from(u, dot(p, u), along, t);
        /* the mark's own right, turned with it */
        const right: Point = [-u[1], u[0]];
        const cut = dot(along, right) * inward > 0 ? 1 : -1;
        return (
          `<g transform="translate(${f(x)} ${f(y)}) scale(${MARK})">` +
          `${M.sectionMark(0, 0, look.name, look.sheet, { turn, cut })}</g>`
        );
      };
      mark = `<g class="draw-section-mark">${one(s - OUT, 1)}${one(e + OUT, -1)}</g>`;
    }
  }
  const id = `draw-key-map-clip-${++seq}`;
  return (
    `<g class="draw-key-map" data-view="${look.kind}" data-mark>` +
    `<clipPath id="${id}"><rect x="${x0}" y="${y0}" width="${w}" height="${h}"/></clipPath>` +
    `<rect class="draw-key-map__paper" x="${x0}" y="${y0}" width="${w}" height="${h}"/>` +
    `<g clip-path="url(#${id})">` +
    (plan.neighbours ? path('next', plan.neighbours.map((r) => B.pathOf(r.map(P))).join('')) : '') +
    (plan.lines ? path('next', plan.lines.map((r) => B.pathOf(r.map(P), false)).join('')) : '') +
    (plan.site
      ? path('site', B.pathOf(plan.site.map(P)), ` stroke-dasharray="${SITE_DASH}"`)
      : '') +
    path('building', built.map((r) => B.pathOf(r)).join('')) +
    `</g>${mark}` +
    UI.draw.north(
      { form: 'firm', letter: 'true', rotation: String(f(plan.north + (plan.turn ?? 0))) },
      x0 + NORTH[0],
      y0 + NORTH[1],
    ) +
    `<rect class="draw-key-map__frame" x="${x0}" y="${y0}" width="${w}" height="${h}"/>` +
    `<text class="draw-tx draw-key-map__words" data-anchor="end" x="${x0 + w}" y="${f(y0 + h + 3.2)}">KEY MAP</text>` +
    '</g>'
  );
};

/** Lines are followed every STEP mm, so one that only goes round the place is not taken for one in it. */
const STEP = 0.5;
const read = (svg: SVGSVGElement, name: string, field: Field): Seen => {
  const home = svg.getScreenCTM()!.inverse();
  const space = (el: SVGGraphicsElement) => home.multiply(el.getScreenCTM()!);
  const put = (m: DOMMatrix, x: number, y: number): Point => {
    const p = new DOMPoint(x, y).matrixTransform(m);
    return [p.x, p.y];
  };
  const boxOf = (el: SVGGraphicsElement): Box => {
    const b = el.getBBox();
    const m = space(el);
    const corners = [b.x, b.x + b.width].flatMap((x) =>
      [b.y, b.y + b.height].map((y) => put(m, x, y)),
    );
    const [[l, r], [t, d]] = [span(corners, [1, 0]), span(corners, [0, 1])];
    return [l, t, r - l, d - t];
  };
  const [x, y, w, h] = covered(field);
  const within = ([px, py]: Point, [bx, by, bw, bh]: Box) =>
    px > bx && px < bx + bw && py > by && py < by + bh;
  const inside = new Set<string>();
  for (const el of svg.querySelectorAll<SVGGraphicsElement>(
    ':is(path, rect, circle, ellipse, line, polyline, polygon, text, image)',
  )) {
    if (el.closest('.draw-key-map, .draw-sheet-own, defs, clipPath, pattern')) continue;
    const look = getComputedStyle(el);
    if (!el.getClientRects().length || look.visibility === 'hidden') continue;
    const [bx, by, bw, bh] = boxOf(el);
    if (bx >= x + w || x >= bx + bw || by >= y + h || y >= by + bh) continue;
    /* what a clip path cuts off is not on the sheet; a clip path lies in the space of what it clips */
    const held: ((p: Point) => boolean)[] = [];
    for (
      let c = el.closest('[clip-path]');
      c;
      c = c.parentElement?.closest('[clip-path]') ?? null
    ) {
      const id = c.getAttribute('clip-path')!.match(/#([^)]+)/)?.[1];
      const edge = svg.querySelector<SVGGeometryElement>(`[id="${id}"] > *`);
      if (!edge || !(c instanceof SVGGraphicsElement)) continue;
      const m = space(c).inverse();
      held.push((p) => edge.isPointInFill(new DOMPoint(...p).matrixTransform(m)));
    }
    const shown = (p: Point) => held.every((h) => h(p));
    let hit = !(el instanceof SVGGeometryElement);
    if (el instanceof SVGGeometryElement) {
      const m = space(el);
      const n = Math.ceil(el.getTotalLength() / STEP);
      for (let i = 0; i <= n && !hit; i++) {
        const q = el.getPointAtLength(i * STEP);
        const p = put(m, q.x, q.y);
        hit = within(p, [x, y, w, h]) && shown(p);
      }
      /* a surface that lies under the whole place */
      const mid: Point = [x + w / 2, y + h / 2];
      if (!hit && look.fill !== 'none')
        hit = el.isPointInFill(new DOMPoint(...mid).matrixTransform(m.inverse())) && shown(mid);
    }
    if (hit) inside.add(el.textContent?.trim() || (el.getAttribute('class') ?? el.tagName));
  }
  const map = svg.querySelector<SVGGraphicsElement>('.draw-key-map__frame');
  return {
    name,
    map: map?.getClientRects().length ? boxOf(map) : null,
    inside: [...inside],
  };
};

const check = (sheets: Seen[], field: Field): string[] => {
  const want = place(field);
  const say = (b: Box) => b.map((n) => Number(n.toFixed(2))).join(' ');
  const same = (a: Box, b: Box) => a.every((n, i) => Math.abs(n - b[i]!) < 0.02);
  const first = sheets.find((s) => s.map);
  return sheets.flatMap(({ name, map, inside }) => {
    if (!map) return [`${name}: no key map`];
    const bad = inside.map((s) => `${name}: "${s}" lies in the place of the key map`);
    if (!same(map, want)) bad.push(`${name}: the key map is at ${say(map)}, not ${say(want)}`);
    if (!same(map, first!.map!))
      bad.push(`${name}: the key map is not where, or not as large as, on ${first!.name}`);
    return bad;
  });
};

export const keyMap = { SIZE, place, inTheWay, draw, read, check };
UI.draw.keyMap = keyMap;
