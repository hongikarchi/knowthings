/* schedule.ts: the markup of a schedule table (schedule.css). Adds Layout.h.schedule. Needs layout.ts.
   Layout.h.schedule(data, { density: "dense", slot }) -> html
   data {
     cols      14                                   number of months across
     nameWidth "150px"                              optional: the width of the name column
     years     [{ name: "2026", n: 2 }]             n = months of that year shown
     quarters  [{ name: "4분기", n: 3 }]             optional row between years and months
     months    ["11", "12", "1", ...]               one per column
     rows      [ { section: "name" }                a name over the rows that follow, or
                 { name, state: "outside",
                   bars:     [{ a, n, name, note, tone: 0 | 1 | 2 | 3 | "accent", lane, go }]   a = first column (0-based), n = columns
                   lines:    [{ x, name, kind: "decision" | "key", level, side: "left", go }]   x in columns; level 0 is the top label line
                   brackets: [{ a, n, name }] } ]
     legend    [{ kind | tone, name }]
     notes     ["..."]
   }
   A row's lanes from the top: label lines (as many levels as its lines use), the brackets, the bar lanes. A line runs
   from its label down to the foot of the bars. A row without bars is a row of dates: it keeps no bar lane, and its
   lines end a short way under the lowest label.
   go: the id of a page; the bar or the line's label is then a button with data-go, which a deck turns to (deck.ts). */
import { Layout } from './layout';

export interface Span {
  name: string;
  n: number;
}
export interface Bar {
  a: number;
  n: number;
  name: string;
  note?: string;
  tone?: number | 'accent';
  lane?: number;
  go?: string;
}
export interface Line {
  x: number;
  name?: string;
  kind?: 'decision' | 'key' | null;
  level?: number;
  side?: 'left' | null;
  go?: string | null;
}
export interface Bracket {
  a: number;
  n: number;
  name: string;
}
export type Row =
  | { section: string }
  | {
      section?: undefined;
      name: string;
      state?: 'outside' | null;
      bars?: Bar[];
      lines?: Line[];
      brackets?: Bracket[];
    };
export interface Schedule {
  cols: number;
  nameWidth?: string;
  years?: Span[];
  quarters?: Span[];
  months: string[];
  rows: Row[];
  legend?: { kind?: string; tone?: number | string; name: string }[];
  notes?: string[];
}
interface Sizes {
  bar: number;
  level: number;
  bracket: number;
  gap: number;
  foot: number;
}

const h = Layout.h,
  esc = h.esc;
const SIZE: Record<'roomy' | 'dense', Sizes> = {
  roomy: { bar: 67, level: 27, bracket: 20, gap: 4, foot: 14 },
  dense: { bar: 15, level: 14, bracket: 14, gap: 2, foot: 6 },
};
function tag(name: string, go?: string | null): [string, string] {
  return go ? ['button type="button" data-go="' + esc(go) + '"', 'button'] : [name, name];
}

function spans(list: Span[], cls: string): string {
  return (
    '<div class="layout-schedule__' +
    cls +
    '">' +
    list
      .map((y) => '<span style="grid-column:span ' + y.n + '">' + esc(y.name) + '</span>')
      .join('') +
    '</div>'
  );
}
function row(r: Row, z: Sizes, firsts: number[]): string {
  if (r.section) return '<div class="layout-schedule__section">' + esc(r.section) + '</div>';
  const bars = ('bars' in r && r.bars) || [],
    lines = ('lines' in r && r.lines) || [],
    br = ('brackets' in r && r.brackets) || [];
  const levels = lines.reduce((m, l) => (l.name ? Math.max(m, (l.level || 0) + 1) : m), 0);
  const lanes = bars.reduce((m, b) => Math.max(m, (b.lane || 0) + 1), 1);
  const top = levels * z.level + (br.length ? z.bracket : 0),
    total = top + (bars.length ? lanes * (z.bar + z.gap) - z.gap : z.foot);
  const named = r as { name: string; state?: string | null };
  return (
    '<div class="layout-schedule__row"' +
    (named.state ? ' data-state="' + named.state + '"' : '') +
    '><div class="layout-schedule__name">' +
    esc(named.name) +
    '</div><div class="layout-schedule__track">' +
    firsts.map((x) => '<i class="layout-schedule__yearline" style="--_x:' + x + '"></i>').join('') +
    '<div class="layout-schedule__lanes" style="height:' +
    total +
    'px">' +
    lines
      .map((l) => {
        const t = (l.level || 0) * z.level,
          g = tag('em', l.go);
        return (
          '<span class="layout-schedule__line"' +
          (l.kind ? ' data-kind="' + l.kind + '"' : '') +
          (l.side ? ' data-side="' + l.side + '"' : '') +
          ' style="--_x:' +
          l.x +
          ';top:' +
          t +
          'px;height:' +
          (total - t) +
          'px">' +
          (l.name ? '<' + g[0] + '>' + esc(l.name) + '</' + g[1] + '>' : '') +
          '</span>'
        );
      })
      .join('') +
    br
      .map(
        (b) =>
          '<span class="layout-schedule__bracket" style="--_a:' +
          b.a +
          ';--_n:' +
          b.n +
          ';top:' +
          (levels * z.level + z.bracket - 12) +
          'px"><em>' +
          esc(b.name) +
          '</em></span>',
      )
      .join('') +
    bars
      .map((b) => {
        const g = tag('span', b.go);
        return (
          '<' +
          g[0] +
          ' class="layout-schedule__bar"' +
          (b.tone ? ' data-tone="' + b.tone + '"' : '') +
          ' style="--_a:' +
          b.a +
          ';--_n:' +
          b.n +
          ';top:' +
          (top + (b.lane || 0) * (z.bar + z.gap)) +
          'px"><b>' +
          esc(b.name) +
          '</b>' +
          (b.note ? '<small>' + esc(b.note) + '</small>' : '') +
          '</' +
          g[1] +
          '>'
        );
      })
      .join('') +
    '</div></div></div>'
  );
}

export function schedule(d: Schedule, o: { density?: string | null; slot?: string } = {}): string {
  const z = SIZE[o.density === 'dense' ? 'dense' : 'roomy'],
    firsts: number[] = [];
  let x = 0;
  (d.years || []).forEach((y, i) => {
    if (i) firsts.push(x);
    x += y.n;
  });
  return (
    '<div class="layout-schedule"' +
    (o.density ? ' data-density="' + o.density + '"' : '') +
    (o.slot ? ' data-slot="' + o.slot + '"' : '') +
    ' style="--_cols:' +
    d.cols +
    (d.nameWidth ? ';--_namew:' + d.nameWidth : '') +
    '">' +
    '<div class="layout-schedule__head"><div></div><div>' +
    spans(d.years || [], 'years') +
    (d.quarters ? spans(d.quarters, 'quarters') : '') +
    '<div class="layout-schedule__months">' +
    d.months
      .map(
        (m, i) =>
          '<span' + (firsts.indexOf(i) >= 0 ? ' data-first' : '') + '>' + esc(m) + '</span>',
      )
      .join('') +
    '</div></div></div>' +
    d.rows.map((r) => row(r, z, firsts)).join('') +
    (d.legend
      ? '<div class="layout-schedule__legend">' +
        d.legend
          .map(
            (g) =>
              '<span' +
              (g.kind ? ' data-kind="' + g.kind + '"' : '') +
              (g.tone != null ? ' data-tone="' + g.tone + '"' : '') +
              '><i></i>' +
              esc(g.name) +
              '</span>',
          )
          .join('') +
        '</div>'
      : '') +
    (d.notes
      ? '<ul class="layout-schedule__notes">' +
        d.notes.map((n) => '<li>' + esc(n) + '</li>').join('') +
        '</ul>'
      : '') +
    '</div>'
  );
}

h.schedule = schedule;
