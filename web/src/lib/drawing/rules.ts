/* rules.ts: the office's rules for leaders and dimensions (user, 2026-12-14; docs/drawing.md, "Leaders and
   dimensions"), as pure functions: what draws a leader or a chain, and what checks one. Lengths are paper mm, dimension
   values model mm. Nothing here touches the page, so the tests and the scripts call it directly.

     slant(at, rise, side)         the usual leader: 45 degrees from the thing, then a short shelf to its words
     level(at, length, side)       the leader of words beside their thing: one level line
     place(things, where)          finds the words a place that one of the two reaches; throws when none does
     checkShape(points, o)         what is wrong with the shape of one leader, in words; [] when nothing is
     checkLeaders(leaders, rooms)  what is wrong with the leaders of one drawing, in words; [] when nothing is
     stepAt(scale)                 the step figures go in at a scale: 10 mm, on a detail 1
     clear(width, step)            the figure of a clear width, rounded down
     levelAt(height, step)         the figure of a level, rounded as the places of a chain from ±0 are
     chain(points, step, clears)   the figures of a chain and its total, rounded so that they add up
     checkChain(c)                 what is wrong with a chain, in words; [] when nothing is */

export type Point = [number, number];
/** start: the words run on to the right of the shelf's end; end: to the left of it */
export type Side = 'start' | 'end';

/** x, y, width, height */
export type Box = [number, number, number, number];

/** One leader as drawn: from the thing to the end of the level shelf, where the words stand. */
export interface Leader {
  name: string;
  points: Point[];
  side: Side;
  /** what its words cover */
  words?: Box;
  /** a right angle, said on purpose: neither of the two usual shapes reaches */
  square?: boolean;
  /** the shelf the drawer gave, mm; left out, about SHELF */
  shelf?: number;
}
/** Something to be named. size: the width and height of its words. */
export interface Thing {
  name: string;
  at: Point;
  size: [number, number];
  /** the side the words must stand on; left out, the nearer one is taken */
  side?: Side;
  /** the words stand beside it: a level line. Left out, 45 degrees first, and level where that does not fit */
  level?: boolean;
  /** allows a right angle, taken only when neither usual shape reaches */
  square?: boolean;
  /** the drawer's own leader, as the office's drawing set gives it: how far down the paper the words stand (below 0 up),
      0 for a level line. Given, place() draws exactly that and searches nothing. */
  rise?: number;
  /** the level piece at the words, mm, with rise: SHELF after 45 degrees, LEVEL for a level line */
  shelf?: number;
}
/** Where the words may stand, and what their leaders may not or should not cross. */
export interface Where {
  /** the free parts of the paper: words lie wholly inside one of them */
  words: Box[];
  /** a leader never runs through a room that is not its thing's */
  rooms?: Point[][];
  /** other materials: a leader crosses as little of them as it can */
  over?: Point[][];
}
/** One chain as printed. total is the figure of the whole run, where one is printed. */
export interface Chain {
  values: number[];
  total?: number;
  scale: number;
  /** figures printed as they are, off the step: a minimum set by law is never rounded up */
  exact?: number[];
  /** the clear widths among the figures: which one, and its true mm */
  clear?: { figure: number; mm: number }[];
}

/** the level piece beside the words, mm, and how far it may be off that */
export const SHELF = 3;
const SHELF_OFF = 1;
/** from the end of the line to the words, mm */
export const GAP = 0.9;
/** words this near, mm, stand beside their thing and can take a level line */
const BESIDE = 10;
/** the slanted piece goes at least this far up or down, mm: shorter, beside its shelf, it looks like a cut corner */
const LEAST = 4;
/** a level leader the drawer gives no length, mm (the office's drawing set) */
export const LEVEL = 6;
/** how far place() looks for words, mm. No rule: the office's drawing set sets no longest leader */
const REACH = 60;
/** the least paper between two notes, mm */
const AIR = 1.5;
/** figures go in steps of this many mm, except on details */
export const STEP = 10;
/** details print the true mm: this scale and larger ones (1/20, 1/10, 1/5) */
export const DETAIL = 20;

const NEAR = 0.01;
const near = (a: number, b: number): boolean => Math.abs(a - b) < NEAR;

const way = (side: Side): 1 | -1 => (side === 'start' ? 1 : -1);

/** The usual leader: 45 degrees from the thing, then the shelf. rise: how far down the paper its words stand from the
    thing, below 0 up. Where the words stand along the paper follows from it, so no second bend can come about. */
export function slant(at: Point, rise: number, side: Side = 'start', shelf = SHELF): Point[] {
  if (near(rise, 0)) throw new Error('words on the height of their thing take a level leader');
  const x = at[0] + way(side) * Math.abs(rise);
  return [at, [x, at[1] + rise], [x + way(side) * shelf, at[1] + rise]];
}
/** The leader of words beside their thing: one level line. */
export const level = (at: Point, length: number, side: Side = 'start'): Point[] => [
  at,
  [at[0] + way(side) * length, at[1]],
];
/** The last resort: upright from the thing, then the shelf. */
const square = (at: Point, rise: number, side: Side): Point[] => [
  at,
  [at[0], at[1] + rise],
  [at[0] + way(side) * SHELF, at[1] + rise],
];

const turn = (a: Point, b: Point, c: Point): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const spans = (a: number, b: number, c: number, d: number): boolean =>
  Math.max(Math.min(a, b), Math.min(c, d)) <= Math.min(Math.max(a, b), Math.max(c, d)) + 1e-9;

/** Whether two lines cross, touch or lie on each other. */
export function crosses(p: Point[], q: Point[]): boolean {
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1]!, p[i]!];
    for (let j = 1; j < q.length; j++) {
      const [c, d] = [q[j - 1]!, q[j]!];
      if (
        turn(a, b, c) * turn(a, b, d) <= 1e-9 &&
        turn(c, d, a) * turn(c, d, b) <= 1e-9 &&
        spans(a[0], b[0], c[0], d[0]) &&
        spans(a[1], b[1], c[1], d[1])
      )
        return true;
    }
  }
  return false;
}

export const inside = ([x, y]: Point, pts: Point[]): boolean => {
  let odd = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [pts[i]!, pts[j]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
};
const PACE = 0.2;
/** places along a line, PACE apart, its two ends left out */
const along = (points: Point[]): Point[] =>
  points.slice(1).flatMap((b, i) => {
    const a = points[i]!;
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / PACE));
    return Array.from({ length: n }, (_, k): Point => {
      const t = (k + 0.5) / n;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    });
  });
const ring = ([x, y, w, h]: Box): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
  [x, y],
];
const hits = (points: Point[], box: Box): boolean =>
  crosses(points, ring(box)) || inside(points[0]!, ring(box));
const overlap = (a: Box, b: Box, air = 0): boolean =>
  a[0] < b[0] + b[2] + air &&
  b[0] < a[0] + a[2] + air &&
  a[1] < b[1] + b[3] + air &&
  b[1] < a[1] + a[3] + air;
/** The rooms a line runs through that are not its thing's. A thing in no room, such as a wall, may have its words in
    the room beside it. */
const strange = (points: Point[], rooms: Point[][]): number[] => {
  const own =
    rooms.find((r) => inside(points[0]!, r)) ?? rooms.find((r) => inside(points.at(-1)!, r));
  const line = along(points);
  return rooms.flatMap((r, i) => (r !== own && line.some((p) => inside(p, r)) ? [i + 1] : []));
};

/** One straight level line, or 45 degrees and then a shelf of about 3 mm that runs on the same way; a right angle only
    where it is said on purpose. side: where the words stand; left out, either. */
export function checkShape(
  points: Point[],
  { side, square = false, shelf: given }: { side?: Side; square?: boolean; shelf?: number } = {},
): string[] {
  const bad: string[] = [];
  const pieces = points
    .slice(1)
    .map((b, i): Point => [b[0] - points[i]![0], b[1] - points[i]![1]])
    .filter(([x, y]) => !near(Math.hypot(x, y), 0));
  /* a place on a straight line is no bend */
  const line = pieces.filter((b, i) => {
    const a = pieces[i - 1];
    return !a || !near(a[0] * b[1] - a[1] * b[0], 0) || a[0] * b[0] + a[1] * b[1] < 0;
  });
  if (line.length > 2) bad.push(`bends ${line.length - 1} times, once at most`);
  for (const [x, y] of line.map(([x, y]) => [Math.abs(x), Math.abs(y)] as const))
    if (!near(x, 0) && !near(y, 0) && !near(x, y))
      bad.push(`${((Math.atan2(y, x) * 180) / Math.PI).toFixed(1)} degrees, not 45`);
  const last = pieces.at(-1);
  if (!last || !near(last[1], 0)) return [...bad, 'no level shelf beside its words'];
  if (side && last[0] * way(side) < 0) bad.push('its shelf runs away from its words');
  if (line.length !== 2) return bad;
  const [first, shelf] = [line[0]!, Math.abs(points.at(-1)![0] - points.at(-2)![0])];
  if (near(first[0], 0) && !square)
    bad.push('a right angle; move the words so that 45 degrees reach them');
  if (first[0] * last[0] < 0) bad.push('its shelf folds back');
  if (given === undefined && Math.abs(shelf - SHELF) > SHELF_OFF + NEAR)
    bad.push(`a shelf of ${shelf.toFixed(1)} mm, not about ${SHELF}`);
  return bad;
}

/** The shape of each leader; no leader crosses another, runs through another's words or through a room that is not its
    thing's; no two words lie on each other. Words that do not stand in one column are no fault. */
export function checkLeaders(leaders: Leader[], rooms: Point[][] = []): string[] {
  const bad: string[] = [];
  leaders.forEach((l, i) => {
    bad.push(...checkShape(l.points, l).map((s) => `${l.name}: ${s}`));
    for (const n of strange(l.points, rooms))
      bad.push(`${l.name} runs through another room (${n})`);
    for (const o of leaders.slice(0, i)) {
      if (crosses(l.points, o.points)) bad.push(`${l.name} crosses ${o.name}`);
      for (const [a, b] of [
        [l, o],
        [o, l],
      ] as const)
        if (b.words && hits(a.points, b.words))
          bad.push(`${a.name} runs through the words of ${b.name}`);
      if (l.words && o.words && overlap(l.words, o.words))
        bad.push(`the words of ${l.name} lie on those of ${o.name}`);
    }
  });
  return bad;
}

/** Finds each thing's words a place: the shortest leader that ends in a free part of the paper and
    breaks no rule, with as little as possible of it over other materials. 45 degrees and a shelf come first, then a level
    line, then, where it is allowed, a right angle. Words keep the order they are given in; one
    that finds no place goes first the next time. Throws, naming the thing, when nothing fits. */
export function place(things: Thing[], { words, rooms = [], over = [] }: Where): Leader[] {
  const shapes = (t: Thing): { l: Leader; cost: number }[] => {
    const sides: Side[] = t.side ? [t.side] : ['start', 'end'];
    if (t.rise !== undefined) {
      const side = sides[0]!;
      const shelf = t.shelf ?? (near(t.rise, 0) ? LEVEL : SHELF);
      const points = near(t.rise, 0) ? level(t.at, shelf, side) : slant(t.at, t.rise, side, shelf);
      const [x, y] = points.at(-1)!;
      const [w, h] = t.size;
      const box: Box = [side === 'start' ? x + GAP : x - GAP - w, y - h / 2, w, h];
      return [{ l: { name: t.name, side, points, words: box, shelf }, cost: 0 }];
    }
    const rises: number[] = [];
    for (let d = LEAST; d <= REACH; d += 0.25) rises.push(-d, d);
    const found = sides.flatMap((side) => {
      const lines: { points: Point[]; square?: boolean; last?: number }[] = [];
      for (let d = SHELF; d <= BESIDE; d += 0.25)
        lines.push({ points: level(t.at, d, side), last: t.level ? 0 : 1 });
      if (!t.level) for (const d of rises) lines.push({ points: slant(t.at, d, side) });
      if (t.square)
        for (const d of rises) lines.push({ points: square(t.at, d, side), square: true, last: 2 });
      return lines.flatMap(({ points, square: right, last = 0 }) => {
        const [x, y] = points.at(-1)!;
        const [w, h] = t.size;
        const box: Box = [side === 'start' ? x + GAP : x - GAP - w, y - h / 2, w, h];
        const free = words.some(
          (f) =>
            box[0] >= f[0] - NEAR &&
            box[1] >= f[1] - NEAR &&
            box[0] + w <= f[0] + f[2] + NEAR &&
            box[1] + h <= f[1] + f[3] + NEAR,
        );
        if (!free || strange(points, rooms).length) return [];
        const line = along(points);
        const long = points
          .slice(1)
          .reduce((n, b, i) => n + Math.hypot(b[0] - points[i]![0], b[1] - points[i]![1]), 0);
        const others = over.filter((m) => !inside(t.at, m));
        const part = line.filter((p) => others.some((m) => inside(p, m))).length / line.length;
        const l: Leader = { name: t.name, side, points, words: box, square: right };
        return [{ l, cost: long * (1 + 3 * part) + last * 1000 }];
      });
    });
    return found.sort((a, b) => a.cost - b.cost);
  };
  const can = new Map(things.map((t) => [t, shapes(t)]));
  let order = things;
  for (let turn = 0; turn <= things.length * things.length; turn++) {
    const set = new Map<Thing, Leader>();
    const stuck = order.find((t) => {
      const fit = can
        .get(t)!
        .find(({ l }) =>
          [...set.values()].every(
            (o) => !overlap(l.words!, o.words!, AIR) && !checkLeaders([o, l]).length,
          ),
        );
      if (fit) set.set(t, fit.l);
      return !fit;
    });
    if (!stuck) return things.map((t) => set.get(t)!);
    if (stuck === order[0])
      throw new Error(
        `${stuck.name}: no leader reaches a free place for its words, neither 45 degrees and a shelf nor a level line; ` +
          'give the words more room, the other side, or another place on the thing',
      );
    order = [stuck, ...order.filter((t) => t !== stuck)];
  }
  throw new Error(
    `no places for all of these words together: ${things.map((t) => t.name).join(', ')}; give them more room`,
  );
}

export const stepAt = (scale: number): number => (scale > DETAIL ? STEP : 1);

/** The figure of a clear width, the width one really passes through: rounded down, since one printed wider than it is
    would hide that it falls short of a legal minimum. A hair under a step, left by the arithmetic, is that step. */
export const clear = (width: number, step = STEP): number => Math.floor(width / step + 1e-6) * step;

/** The figure of a level. Rounded as a chain rounds its places, so levels and the storey heights between them agree. */
export const levelAt = (height: number, step = STEP): number => Math.round(height / step) * step;

/** The figures of a chain through points in model mm. The places are rounded, not the lengths between them, so the
    figures always add up to the total. step: stepAt(scale). clears: which figures are clear widths; each is rounded
    down, and what it gives up goes to its neighbour, the wall. The total is a clear width only where it is the one
    figure there is. */
export function chain(
  points: number[],
  step = STEP,
  clears: number[] = [],
): { values: number[]; total: number; clear: { figure: number; mm: number }[] } {
  const at = points.map((p) => Math.round(p / step) * step);
  const held = [...clears]
    .sort((a, b) => a - b)
    .map((i) => {
      const [from, to] = [points[i], points[i + 1]];
      if (from === undefined || to === undefined) throw new Error(`the chain has no figure ${i}`);
      const width = clear(Math.abs(to - from), step) * Math.sign(to - from);
      if (i + 2 < at.length || i === 0) at[i + 1] = at[i]! + width;
      else if (!clears.includes(i - 1)) at[i] = at[i + 1]! - width;
      else if (at[i + 1]! - at[i]! !== width)
        throw new Error('clear widths side by side to the end of a chain leave no wall between');
      return { figure: i, mm: Math.abs(to - from) };
    });
  return {
    values: at.slice(1).map((p, i) => p - at[i]!),
    total: at.at(-1)! - at[0]!,
    clear: held,
  };
}

/** The figures add up to the total and go in steps of 10 mm; a detail prints the true mm. No clear width is printed
    wider than it is. */
export function checkChain({ values, total, scale, exact = [], clear = [] }: Chain): string[] {
  const bad: string[] = [];
  const sum = values.reduce((a, b) => a + b, 0);
  if (total !== undefined && !near(sum, total))
    bad.push(`the figures add up to ${sum}, the total says ${total}`);
  if (scale > DETAIL)
    for (const v of [...values, ...(total === undefined ? [] : [total])])
      if (v % STEP !== 0 && !exact.includes(v)) bad.push(`${v} is not in steps of ${STEP} mm`);
  for (const { figure, mm } of clear)
    if (Math.abs(values[figure]!) > mm + NEAR)
      bad.push(
        `a clear width of ${Number(mm.toFixed(1))} is printed as ${Math.abs(values[figure]!)}`,
      );
  return bad;
}
