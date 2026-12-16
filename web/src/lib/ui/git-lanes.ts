/* git-lanes.ts: the lanes of a git history, worked out from its commits' parents, and their lines as SVG path strings
   (paths.ts). Pure: no element, class or role. The git graph of the topic code (topics/code.ts) draws its rows from it. */
import { hop, circle } from './paths';

export interface Commit {
  id: string;
  parents: string[];
  message: string;
  date: string;
  refs?: string[];
  head?: boolean;
}

/* geometry in the SVG's own units, one unit a pixel at a 16px rem: code.css sizes the same box in rem */
export const ROW = 28, // 1.75rem, .ui-git-graph__row
  LANE = 16, // 1rem a column
  EDGE = 12, // the first column's centre
  NODE = 4, // the lane graph's plain node at the UI's label size
  RING = 7, // its ring round the checked-out commit
  BEND = 6; // radius of a bend; the run before it clears the ring
export const cx = (col: number) => EDGE + col * LANE;
export const cy = (row: number) => row * ROW + ROW / 2;
export const cat = (col: number) => (col % 12) + 1;

interface Line {
  d: string;
  cat: number;
  top: number;
  bottom: number;
}

/* lanes from parents: walk the commits newest first (children above their parents), keeping per column the commit it waits for */
export function layout(commits: Commit[]) {
  const waiting: (string | null)[] = [],
    col: number[] = [],
    wide = { n: 1 },
    open: { from: number; fromCol: number; via: number; to: string }[] = [],
    lines: Line[] = [];
  const free = () => {
    const i = waiting.indexOf(null);
    return i < 0 ? waiting.length : i;
  };
  const end = (y: number, ringed: boolean, dir: 1 | -1) => y + (ringed ? dir * RING : 0);
  commits.forEach((c, r) => {
    let here = waiting.indexOf(c.id);
    if (here < 0) here = free();
    col[r] = here;
    wide.n = Math.max(wide.n, here + 1);
    /* every line waiting for this commit ends here, turning into its column half a row above it */
    open
      .filter((o) => o.to === c.id)
      .forEach((o) => {
        const from = commits[o.from]!,
          y0 = end(cy(o.from), !!from.head, 1),
          y1 = end(cy(r), !!c.head, -1);
        let d: string;
        if (o.fromCol === o.via && o.via === here)
          d = hop(cx(here), y0, cx(here), y1, 0, 0, 'down');
        else if (o.fromCol !== o.via && (o.via === here || r - o.from < 2))
          d = hop(cx(o.fromCol), y0, cx(here), y1, cy(o.from) + ROW / 2, BEND, 'down');
        else if (o.fromCol === o.via)
          d = hop(cx(o.via), y0, cx(here), y1, cy(r) - ROW / 2, BEND, 'down');
        else
          d =
            hop(
              cx(o.fromCol),
              y0,
              cx(o.via),
              cy(o.from) + ROW,
              cy(o.from) + ROW / 2,
              BEND,
              'down',
            ) + hop(cx(o.via), cy(o.from) + ROW, cx(here), y1, cy(r) - ROW / 2, BEND, 'down');
        lines.push({ d, cat: cat(o.via), top: cy(o.from), bottom: cy(r) });
      });
    for (let i = open.length - 1; i >= 0; i--) if (open[i]!.to === c.id) open.splice(i, 1);
    waiting.forEach((w, i) => {
      if (w === c.id) waiting[i] = null;
    });
    /* the first parent stays in this column; another parent keeps the column already waiting for it, or takes a free one */
    c.parents.forEach((p, k) => {
      let via = k === 0 ? here : waiting.indexOf(p);
      if (via < 0) via = free();
      waiting[via] = p;
      wide.n = Math.max(wide.n, via + 1);
      open.push({ from: r, fromCol: here, via, to: p });
    });
  });
  /* parents beyond the list: straight on to the bottom edge */
  const bottom = commits.length * ROW;
  open.forEach((o) => {
    const y0 = end(cy(o.from), !!commits[o.from]!.head, 1);
    lines.push({
      d: hop(cx(o.fromCol), y0, cx(o.via), bottom, cy(o.from) + ROW / 2, BEND, 'down'),
      cat: cat(o.via),
      top: cy(o.from),
      bottom,
    });
  });
  return { col, lines, lanes: wide.n };
}

/** One row's slice of the graph: its view box, the lines that pass through its band, its node and, on the checked-out
    commit, its ring. The registry (topics/code.ts) and the React component (src/components/git-graph) draw from it. */
export interface RowMarks {
  viewBox: string;
  lines: { cat: number; d: string }[];
  ring: { cat: number; d: string } | null;
  node: { cat: number; d: string };
}
export function rowMarks(m: ReturnType<typeof layout>, commits: Commit[], r: number): RowMarks {
  const top = r * ROW,
    w = EDGE * 2 + (m.lanes - 1) * LANE,
    x = cx(m.col[r]!),
    k = cat(m.col[r]!);
  return {
    viewBox: `0 ${top} ${w} ${ROW}`,
    lines: m.lines
      .filter((l) => l.top < top + ROW && l.bottom > top)
      .map((l) => ({ cat: l.cat, d: l.d })),
    ring: commits[r]!.head ? { cat: k, d: circle(x, cy(r), RING) } : null,
    node: { cat: k, d: circle(x, cy(r), NODE) },
  };
}

/** The words a row is read with, where a screen does not speak of commits and branches. */
export interface CommitWords {
  commit: string;
  branch: string;
  head: string;
}
const commitWords: CommitWords = { commit: '커밋', branch: '가지', head: '지금 받아 둔 커밋' };

/** What a row says to a screen reader: the message, then the branches, the checked-out mark, the date and the id. */
export const spoken = (c: Commit, words: Partial<CommitWords> = {}): string => {
  const w = { ...commitWords, ...words };
  return [
    c.message,
    ...(c.refs || []).map((n) => `${w.branch} ${n}`),
    c.head ? w.head : '',
    c.date,
    `${w.commit} ${c.id.slice(0, 7)}`,
  ]
    .filter(Boolean)
    .join(', ');
};
