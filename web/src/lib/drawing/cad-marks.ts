/* cad-marks.ts: the office's CAD marks as functions of a place on the paper (mm), so that the catalogue's items and a
   whole drawing (the item building-view) draw them from one source. It sets UI.draw.cad. The look, and every size a
   role sets, is in the topics' stylesheets: cad.css, labels.css.

     dimension(at, o)                       a chain along x: its points, the line's height, the figures
     vertical(svg, x)                       a chain turned to run up the paper, read from the right; its points are -y
     level(x, y, name, height, scale)       section and elevation: a triangle on the level, the floor over the height
     planLevel(x, y, finished, structural, scale)
                                            plan: a quartered circle, the finished level over the structural one.
                                            Heights are true mm; they are printed on the 10 mm, on a detail as they are
     bubble(x, y, name)                     a grid axis's name in a circle
     sectionMark(x, y, name, sheet, o)      a split circle in a black corner that points the way one looks
                                            turn: the whole mark turned, degrees clockwise, its letters upright
     useSide(x, y, turn)                    a hollow triangle beside equipment or furniture, pointing to the side people
                                            use it from: the middle of its base at x, y, pointing up, turned clockwise
     split(top, ref)                        the split circle alone (section mark, callout) */
import { UI } from '../ui/ui';
import './draw';
import { levelAt, stepAt } from './rules';

const f = UI.draw.f;
const tx = (cls: string, x: number, y: number, s: string | number, more = '') =>
  `<text class="draw-tx ${cls}" x="${f(x)}" y="${f(y)}"${more ? ' ' + more : ''}>${s}</text>`;
const MID = 'data-anchor="middle"';
/* half the 45 degree tick along each axis: the drawing set's 0.75 x 0.7 (a tick 1.48 long) */
const TICK = 0.525;

export interface DimensionOptions {
  /** where the line runs, mm */
  line: number;
  /** where the witness lines start, and how far they run past the line (signed) */
  from: number;
  past: number;
  /** the figures, mm in the building, printed without a comma; one per space */
  values: number[];
  /** how far each figure moves along the line, paper mm, where its space is too small (the office drawing set's `put`) */
  put?: number[];
}
const dimension = (
  at: number[],
  { line, from, past, values, put = [] }: DimensionOptions,
): string =>
  `<path class="draw-dimension__ext" d="${at.map((x) => `M${f(x)} ${f(from)}V${f(line + past)}`).join('')}"/>` +
  `<path class="draw-dimension__line" d="M${f(at[0]!)} ${f(line)}H${f(at.at(-1)!)}"/>` +
  at
    .map(
      (x) =>
        `<g transform="translate(${f(x)} ${f(line)})"><path class="draw-dimension__tick" d="M${-TICK} ${TICK}L${TICK} ${-TICK}"/></g>`,
    )
    .join('') +
  values
    .map((v, i) =>
      tx(
        'draw-dimension__text',
        (at[i]! + at[i + 1]!) / 2 + (put[i] ?? 0),
        line,
        Math.round(v),
        MID,
      ),
    )
    .join('');
const vertical = (svg: string, x: number): string =>
  `<g data-up transform="translate(${f(x)} 0) rotate(-90)">${svg}</g>`;

/** ±0, +4200, -150: no comma, as a dimension */
const signed = (height: number, scale: number): string => {
  const n = levelAt(height, stepAt(scale));
  return n === 0 ? '±0' : (n > 0 ? '+' : '-') + Math.abs(n);
};
const level = (x: number, y: number, name: string, height: number, scale = 100): string =>
  `<g class="draw-level-mark__one" data-view="section" transform="translate(${f(x)} ${f(y)})">` +
  '<path class="draw-level-mark__line" d="M-1.4 0H15"/><path class="draw-level-mark__tri" d="M-1 -1.7H1L0 0Z"/>' +
  tx('draw-level-mark__name', 0, 0, name) +
  tx('draw-level-mark__height', 0, 0, signed(height, scale)) +
  '</g>';
const planLevel = (
  x: number,
  y: number,
  finished: number,
  structural: number,
  scale = 100,
): string =>
  `<g class="draw-level-mark__one" data-view="plan" transform="translate(${f(x)} ${f(y)})">` +
  '<path class="draw-level-mark__line" d="M-1.6 0H11"/><path class="draw-level-mark__cross" d="M0 -1.6V1.6"/>' +
  '<circle class="draw-level-mark__ring" r="0.95"/>' +
  '<path class="draw-level-mark__tri" d="M0 0V-0.95A0.95 0.95 0 0 1 0.95 0ZM0 0V0.95A0.95 0.95 0 0 1 -0.95 0Z"/>' +
  tx('draw-level-mark__name', 0, 0, 'FL ' + signed(finished, scale)) +
  tx('draw-level-mark__height', 0, 0, 'SL ' + signed(structural, scale)) +
  '</g>';

const bubble = (x: number, y: number, name: string): string =>
  `<g transform="translate(${f(x)} ${f(y)})"><circle class="draw-grid-bubble__ring"/>${tx('draw-grid-bubble__label', 0, 0, name, MID)}</g>`;

const split = (top: string, ref: string): string =>
  '<circle class="draw-cad-circle__ring"/><rect class="draw-cad-circle__split"/>' +
  tx('draw-cad-circle__top', 0, 0, top, MID) +
  tx('draw-cad-circle__ref', 0, 0, ref, MID);

/* the corner is drawn on a circle of 6 and scaled to the role */
const CORNER = 3 * Math.SQRT2;
const sectionMark = (
  x: number,
  y: number,
  name: string,
  sheet: string,
  { look = 'up', cut = 1, turn = 0 }: { look?: string; cut?: 1 | -1; turn?: number } = {},
): string =>
  `<g class="draw-section-mark__end" transform="translate(${f(x)} ${f(y)})">` +
  `<path class="draw-section-mark__cut" d="M0 0H${7 * cut}"${turn ? ` transform="rotate(${f(turn)})"` : ''}/>` +
  `<g transform="rotate(${f((look === 'down' ? 180 : 0) + turn)})"><g class="draw-cad-circle__unit"><path class="draw-section-mark__pointer" d="M0 ${f(-CORNER)}L${f(CORNER)} 0H${f(-CORNER)}Z"/></g></g>` +
  split(name, sheet) +
  '</g>';

const useSide = (x: number, y: number, turn = 0): string =>
  `<g class="draw-use-side"><path class="draw-use-side__tri" d="M-1.1 0H1.1L0 -1.9Z" transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)})"/></g>`;

export const cadMarks = {
  dimension,
  vertical,
  level,
  planLevel,
  bubble,
  split,
  sectionMark,
  useSide,
};
UI.draw.cad = cadMarks;
