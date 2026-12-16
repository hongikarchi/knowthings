import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, rootOf } from '../../lib/catalog/markup';
import { Table, TableCell, TableHead, TableRow } from './Table';

const rows: [string, number, string][] = [
  ['도면', 12, '완료'],
  ['모형', 3, '진행'],
  ['사진', 48, '대기'],
];
const sample = (p: Record<string, any>) => (
  <Table
    {...p}
    headerRow={
      <>
        <TableHead>항목</TableHead>
        <TableHead num>수량</TableHead>
        <TableHead>상태</TableHead>
      </>
    }
    totalRow={
      p.total === 'true' ? (
        <>
          <TableCell header>합계</TableCell>
          <TableCell num>{rows.reduce((n, r) => n + r[1], 0)}</TableCell>
          <TableCell />
        </>
      ) : undefined
    }
  >
    {rows.map(([a, b, c], i) => (
      <TableRow key={a} state={i === 1 ? p.state : undefined}>
        <TableCell>{a}</TableCell>
        <TableCell num>{b}</TableCell>
        <TableCell>{c}</TableCell>
      </TableRow>
    ))}
  </Table>
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('table', sample, { ignoreData: ['ui'] })).toEqual([]);
});

test('the table inside the frame matches the registry, and so does the whole markup', () => {
  // The registry's root is the frame (div.ui-table-wrap), which carries no data-*, so matchRegistry alone would not
  // see density or state: the table element is compared here. data-ui="table-sort" and "table-scroll" are the
  // registry's hooks for UI.init; in React the caller sorts its rows (TableHead's `sort` and `onSort`) and the frame
  // works out its own data-scrolls.
  for (const v of registryVariants('table')) {
    const got = renderToStaticMarkup(sample(v.changed));
    const want = rootOf(v.html.slice(v.html.indexOf('<table')));
    delete want.data['data-ui'];
    expect(rootOf(got.slice(got.indexOf('<table')))).toEqual(want);
    expect(got).toBe(
      v.html.replace(' data-ui="table-sort"', '').replace(' data-ui="table-scroll"', ''),
    );
  }
});

test('a sorted head and a selected row', () => {
  const html = renderToStaticMarkup(
    <Table headerRow={<TableHead sort="ascending">이름</TableHead>}>
      <TableRow selected>
        <TableCell>값</TableCell>
      </TableRow>
    </Table>,
  );
  expect(html).toContain('<th aria-sort="ascending"><button type="button">이름</button></th>');
  expect(html).toContain('<tr data-state="selected" aria-selected="true">');
  expect(renderToStaticMarkup(<TableHead />)).toBe('<th></th>');
});

test('a total row is the tfoot, named by a row header, and the table says it has one', () => {
  const html = renderToStaticMarkup(
    <Table totalRow={<TableCell header>합계</TableCell>}>
      <TableRow>
        <TableCell>값</TableCell>
      </TableRow>
    </Table>,
  );
  expect(html).toContain('data-total="true"');
  expect(html).toContain('<tfoot><tr><th scope="row">합계</th></tr></tfoot>');
  expect(renderToStaticMarkup(<Table />)).toContain('data-total="false"');
});

test('a pinned table says so, and the frame marks no side before it is laid out', () => {
  const html = renderToStaticMarkup(<Table pin="first" />);
  expect(html).toContain('data-pin="first"');
  expect(html).not.toContain('data-scrolls');
  expect(renderToStaticMarkup(<Table />)).toContain('data-pin="none"');
});

test('a head the table is not sorted by is words, not a button', () => {
  expect(renderToStaticMarkup(<TableHead plain>파일</TableHead>)).toBe(
    '<th><span class="ui-table__label">파일</span></th>',
  );
});
