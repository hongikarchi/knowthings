import { expect, test } from 'vitest';
import { byteLength } from './bytes';
import { placeOf, rowGroups, tablesIn, type Table } from './document-tables';

const cells = (text: string, table: Table) =>
  table.rows.map((row) => row.cells.map((c) => text.slice(c.from, c.to)));
const html = (rows: string) => `<table>\n${rows}\n</table>`;

test('a table is read in both forms the extractor writes', () => {
  const text = `앞\n\n${html('<tr><th colspan="2">가</th></tr>\n<tr><td rowspan="3">나</td><td></td></tr>')}\n\n| 다 | 라\\|마 |\n| --- | --- |\n|  | 바 |\n뒤`;
  const [first, second, ...rest] = tablesIn(text);
  expect(rest).toEqual([]);
  expect(cells(text, first!)).toEqual([['가'], ['나', '']]);
  expect(first!.rows[0]!.cells[0]).toMatchObject({ head: true, colSpan: 2, rowSpan: 1 });
  expect(first!.rows[1]!.cells[0]).toMatchObject({ head: false, colSpan: 1, rowSpan: 3 });
  expect(cells(text, second!)).toEqual([
    ['다', '라\\|마'],
    ['', '바'],
  ]);
  expect(text.slice(second!.to)).toBe('\n뒤');
});

test('a table inside a cell belongs to the cell', () => {
  const text = html(`<tr><th>가<br>${html('<tr><th>나</th></tr>')}</th></tr>`);
  const [outer, ...rest] = tablesIn(text);
  expect(rest).toEqual([]);
  expect(cells(text, outer!.rows[0]!.cells[0]!.tables[0]!)).toEqual([['나']]);
});

test.each([
  ['without its end', '<table>\n<tr><td>가</td></tr>'],
  ['cut inside a tag', '<table>\n<tr><td>가</td><td col'],
  ['with a cell left open', '<table>\n<tr><td>가</tr>\n</table>'],
  ['with words between its cells', html('<tr><td>가</td>나<td>다</td></tr>')],
  ['with another attribute', html('<tr><td onclick="가">나</td></tr>')],
  ['with a span of many digits', html('<tr><td colspan="99999">가</td></tr>')],
  ['wider than 1,000 columns', html(`<tr>${'<td colspan="501">가</td>'.repeat(2)}</tr>`)],
  ['without rows', '<table>\n</table>'],
  ['that the document itself writes about', `\\${html('<tr><td>가</td></tr>')}`],
  ['deeper than 5 tables', '<table><tr><td>'.repeat(6) + '</td></tr></table>'.repeat(6)],
  ['without the row of dashes', '| 가 | 나 |\n| 다 | 라 |'],
  ['with another number of dashes', '| 가 | 나 |\n| --- |\n| 다 | 라 |'],
])('a table %s is no table', (_, text) => {
  // the innermost of the tables that are too deep is a whole one by itself
  expect(tablesIn(text).filter((t) => t.from === text.indexOf('<table>') || t.from === 0)).toEqual(
    [],
  );
});

test('a broken table does not take the whole one after it along', () => {
  const whole = html('<tr><td>나</td></tr>');
  const text = `<table>\n<tr><td>가\n\n${whole}`;
  expect(tablesIn(text).map((t) => text.slice(t.from, t.to))).toEqual([whole]);
});

test('a Markdown table ends before a row with another number of cells', () => {
  const text = '| 가 | 나 |\n| --- | --- |\n| 다 | 라 |\n| 마 |';
  expect(cells(text, tablesIn(text)[0]!)).toEqual([
    ['가', '나'],
    ['다', '라'],
  ]);
});

test('a cell reaches over at most 1,000 rows', () => {
  const [table] = tablesIn(html('<tr><td rowspan="9999">가</td></tr>'));
  expect(table!.rows[0]!.cells[0]!.rowSpan).toBe(1000);
});

test('signs that never close are read without going over the text again and again', () => {
  const started = performance.now();
  for (const piece of ['<table><tr><td>', '<table>', '<td ', '| 가 |\n| ---', '<table>\n<tr>'])
    tablesIn(piece.repeat(50_000));
  expect(performance.now() - started).toBeLessThan(2_000);
});

test('the rows are cut in groups, never where a cell reaches over the cut', () => {
  const text = html(
    '<tr><td>가</td></tr><tr><td rowspan="3">나</td></tr><tr></tr><tr></tr><tr><td>다</td></tr>',
  );
  expect(rowGroups(tablesIn(text)[0]!.rows, 1).map((g) => g.length)).toEqual([1, 3, 1]);
});

test('the marked bytes are found in the text, and an edge inside a sign moves behind it', () => {
  const text = '\uFEFF층은 1층<br>주차장 &amp; 창고';
  const at = (from: number, to: number) => {
    const { from: a, to: b } = placeOf(text, {
      start: byteLength(text.slice(0, from)),
      length: byteLength(text.slice(from, to)),
    });
    return text.slice(a, b);
  };
  const br = text.indexOf('<br>');
  expect(at(br - 2, br + 7)).toBe('1층<br>주차장');
  expect(at(br + 2, br + 7)).toBe('주차장');
  expect(at(br - 2, br + 1)).toBe('1층<br>');
  expect(at(br + 4, text.indexOf('amp') + 1)).toBe('주차장 &amp;');
});
