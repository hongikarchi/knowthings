// The tables in a document's text (docs/SPEC.md, "Tables of a document"). The text stays as it is: everything here
// is a place in it. What is not a whole table in one of the extractor's two forms is no table.
import { cutBytes } from './bytes';
import { signs } from './words';

/** A stretch of the text and the tables in it, in order. */
export interface Stretch {
  from: number;
  to: number;
  tables: Table[];
}
export interface Cell extends Stretch {
  head: boolean;
  colSpan: number;
  rowSpan: number;
}
export interface Row {
  from: number;
  to: number;
  cells: Cell[];
}
export interface Table {
  from: number;
  to: number;
  rows: Row[];
}

const MAX_COLUMNS = 1000;
const MAX_ROW_SPAN = 1000;
const MAX_DEPTH = 5;

const START = /(?<!\\)<table>|^\|[^\n]*\n\|(?= *:?-)/gm;

export function tablesIn(text: string): Table[] {
  const tables: Table[] = [];
  START.lastIndex = 0;
  for (let m = START.exec(text); m; m = START.exec(text)) {
    const table = m[0] === '<table>' ? htmlTable(text, m.index) : pipeTable(text, m.index);
    if (!table) continue;
    tables.push(table);
    START.lastIndex = table.to;
  }
  return tables;
}

const ROW = /\s*<tr>/y;
const ROW_END = /\s*<\/tr>/y;
const TABLE_END = /\s*<\/table>/y;
const CELL = /\s*<(t[dh])(?: colspan="(\d{1,4})")?(?: rowspan="(\d{1,4})")?>/y;
const NEXT = /<\/?(?:table|t[rdh])[ >]/g;

function htmlTable(text: string, from: number, depth = 1): Table | null {
  let at = from + '<table>'.length;
  const take = (sign: RegExp) => {
    sign.lastIndex = at;
    const m = sign.exec(text);
    if (m) at = sign.lastIndex;
    return m;
  };
  const rows: Row[] = [];
  while (take(ROW)) {
    const row: Row = { from: at, to: at, cells: [] };
    let columns = 0;
    for (let m = take(CELL); m; m = take(CELL)) {
      const cell: Cell = {
        from: at,
        to: at,
        tables: [],
        head: m[1] === 'th',
        colSpan: Number(m[2]) || 1,
        rowSpan: Math.min(Number(m[3]) || 1, MAX_ROW_SPAN),
      };
      for (;;) {
        const sign = take(NEXT)?.[0];
        if (sign === `</${m[1]}>`) break;
        const inner =
          sign === '<table>' && depth < MAX_DEPTH
            ? htmlTable(text, at - sign.length, depth + 1)
            : null;
        if (!inner) return null;
        cell.tables.push(inner);
        at = inner.to;
      }
      cell.to = at - '</td>'.length;
      row.cells.push(cell);
      columns += cell.colSpan;
      if (columns > MAX_COLUMNS) return null;
    }
    row.to = at;
    if (!take(ROW_END)) return null;
    rows.push(row);
  }
  return rows.length && take(TABLE_END) ? { from, to: at, rows } : null;
}

const RULE = /^\|(?: *:?-{3,}:? *\|)+$/;

function pipeTable(text: string, from: number): Table | null {
  const line = (start: number) => {
    const end = text.indexOf('\n', start);
    return text.slice(start, end < 0 ? undefined : end).trimEnd();
  };
  const next = (start: number) => text.indexOf('\n', start) + 1 || text.length;
  const head = pipeRow(line(from), from, true);
  const rule = next(from);
  if (!head || !RULE.test(line(rule))) return null;
  if (pipeRow(line(rule), rule, false)!.cells.length !== head.cells.length) return null;
  const rows = [head];
  let to = rule + line(rule).length;
  for (let at = next(rule); text[at] === '|'; at = next(at)) {
    const row = pipeRow(line(at), at, false);
    if (row?.cells.length !== head.cells.length) break;
    rows.push(row);
    to = row.to;
  }
  return { from, to, rows };
}

function pipeRow(line: string, from: number, head: boolean): Row | null {
  const edges = [...line.matchAll(/(?<!\\)\|/g)].map((m) => m.index);
  if (edges.length < 2 || edges.length > MAX_COLUMNS || edges.at(-1) !== line.length - 1)
    return null;
  const cells = edges.slice(1).map((end, i): Cell => {
    const start = edges[i]! + 1;
    const words = line.slice(start, end);
    const at = from + start + words.length - words.trimStart().length;
    return { from: at, to: at + words.trim().length, tables: [], head, colSpan: 1, rowSpan: 1 };
  });
  return { from, to: from + line.length, cells };
}

/** Cuts the rows of a table in groups of about `size` signs, never where a cell reaches over the cut. */
export function rowGroups(rows: Row[], size: number): Row[][] {
  const groups: Row[][] = [];
  let group: Row[] = [];
  let reach = 0;
  for (const row of rows) {
    group.push(row);
    reach -= 1;
    for (const cell of row.cells) reach = Math.max(reach, cell.rowSpan - 1);
    if (reach <= 0 && row.to - group[0]!.from >= size) {
      groups.push(group);
      group = [];
    }
  }
  return group.length ? [...groups, group] : groups;
}

/** The place in the text of the marked bytes. An edge inside a sign that is shown as another moves behind it. */
export function placeOf(text: string, mark: { start: number; length: number }) {
  const [before, marked] = cutBytes(text, mark.start, mark.length);
  const behind = (at: number) => {
    const from = Math.max(0, at - 5);
    for (const m of text.slice(from, at + 5).matchAll(signs)) {
      const start = from + m.index;
      if (start < at && at < start + m[0].length) return start + m[0].length;
    }
    return at;
  };
  return { from: behind(before.length), to: behind(before.length + marked.length) };
}
