/* paths.ts: SVG path strings shared by the graphs of the systems: the lane graph (src/lib/layout/lane-graph.ts) and the
   git graph (topics/code.ts). Pure functions of numbers; no element, class or role. Taken from lane-graph.ts as they
   were, so that its drawing stays the same to the character.

   hop(x0, y0, x1, y1, m, r)            a line from one lane to another through two rounded bends: along x to m, across
                                        to y1, along again to x1 (lanes as rows)
   hop(x0, y0, x1, y1, m, r, 'down')    the same turned a quarter: along y to m, across to x1, along to y1 (lanes as
                                        columns, newest at the top)
   circle(x, y, r)                      a whole circle as one path
   cross(x, y, d)                       two strokes of half-width d crossing at (x, y) */

/** A line between two lanes through two rounded bends at `m` along the run. */
export function hop(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  m: number,
  rr: number,
  run: 'right' | 'down' = 'right',
): string {
  /* written along/across, so that one body serves both directions: (a, c) is (x, y) running right, (y, x) running down */
  const down = run === 'down',
    a0 = down ? y0 : x0,
    c0 = down ? x0 : y0,
    a1 = down ? y1 : x1,
    c1 = down ? x1 : y1,
    along = down ? 'V' : 'H',
    across = down ? 'H' : 'V',
    pt = (a: number, c: number) => (down ? c + ',' + a : a + ',' + c);
  if (c0 === c1) return 'M' + pt(a0, c0) + along + a1;
  const dir = c1 > c0 ? 1 : -1;
  rr = Math.min(rr, Math.abs(c1 - c0) / 2);
  return (
    'M' +
    pt(a0, c0) +
    along +
    (m - rr) +
    'Q' +
    pt(m, c0) +
    ' ' +
    pt(m, c0 + dir * rr) +
    across +
    (c1 - dir * rr) +
    'Q' +
    pt(m, c1) +
    ' ' +
    pt(m + rr, c1) +
    along +
    a1
  );
}

/** A whole circle as one path. */
export function circle(x: number, y: number, r: number): string {
  return (
    'M' +
    (x - r) +
    ',' +
    y +
    'a' +
    r +
    ',' +
    r +
    ' 0 1,0 ' +
    2 * r +
    ',0a' +
    r +
    ',' +
    r +
    ' 0 1,0 ' +
    -2 * r +
    ',0z'
  );
}

/** Two strokes crossing at (x, y), each 2d long. */
export function cross(x: number, y: number, d: number): string {
  return (
    'M' +
    (x - d) +
    ',' +
    (y - d) +
    'L' +
    (x + d) +
    ',' +
    (y + d) +
    'M' +
    (x - d) +
    ',' +
    (y + d) +
    'L' +
    (x + d) +
    ',' +
    (y - d)
  );
}
