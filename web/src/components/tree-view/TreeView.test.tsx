import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  matchRegistry,
  normalizeMarkup,
  propName,
  registryVariants,
} from '../../lib/catalog/markup';
import { tabStop, TreeView, type TreeNode } from './TreeView';

const items: TreeNode[] = [
  {
    label: '도면',
    children: [
      {
        label: '평면도',
        children: [{ label: '1층 평면도', selected: true }, { label: '2층 평면도' }],
      },
      { label: '단면도', expanded: false, children: [{ label: '종단면도' }] },
    ],
  },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui: the registry's behaviour is wired by UI.init; here it is React state (ADR-005, "Behaviour").
  expect(
    matchRegistry('tree-view', (p) => <TreeView items={items} aria-label="파일" {...p} />, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test('a branch opens by the tree or by its node, and the selected row is current', () => {
  const html = renderToStaticMarkup(<TreeView items={items} />);
  expect(html).toContain('aria-expanded="true"');
  expect(html).toMatch(/aria-expanded="false"[^]*<ul role="group" hidden="">/);
  expect(html).toMatch(/aria-current="true"[^>]*>.*?1층 평면도/);
  const closed = renderToStaticMarkup(<TreeView items={items} expanded="false" />);
  expect(closed).not.toContain('aria-expanded="true"');
});

test('a shown state is drawn on the selected row', () => {
  const html = renderToStaticMarkup(<TreeView items={items} state="hover" />);
  expect(html).toMatch(/data-state="hover"[^>]*>.*?1층 평면도/);
});

test("a branch's count is shown as digits and read with its words, which the caller may change", () => {
  const count = (words: string, digits: number) =>
    `<span class="ui-tree-view__count"><span class="ui-vh"> ${words}</span><span aria-hidden="true">${digits}</span></span>`;
  const one = (node: TreeNode, label?: (n: number) => string) =>
    renderToStaticMarkup(<TreeView items={[node]} countLabel={label} />);
  const branch = { label: '도면', children: [{ label: '배치도' }, { label: '평면도' }] };
  expect(one(branch)).toContain(count('2개', 2));
  expect(one(branch, (n) => `${n}장`)).toContain(count('2장', 2));
  // a count given overrides the number of children; a word is shown and read as given
  expect(one({ ...branch, count: 5 })).toContain(count('5개', 5));
  expect(one({ ...branch, count: '많음' })).toContain(
    '<span class="ui-tree-view__count">많음</span>',
  );
});

/** The registry's tree: 도면 (open) holds 평면도 (as the tree says) and 단면도 (closed); 모형 (closed) beside it. */
const registryItems: TreeNode[] = [
  {
    label: '도면',
    expanded: true,
    count: 3,
    children: [
      { label: '평면도', children: [{ label: '1층 평면도' }, { label: '2층 평면도' }] },
      { label: '단면도', expanded: false, children: [{ label: '종단면도' }] },
    ],
  },
  { label: '모형', expanded: false, children: [{ label: '1:200 모형' }] },
];

test('every variant is the registry tree: treeitems with their level, one Tab stop, groups', () => {
  for (const v of registryVariants('tree-view')) {
    const props = Object.fromEntries(Object.entries(v.changed).map(([k, x]) => [propName(k), x]));
    const got = renderToStaticMarkup(
      <TreeView items={registryItems} aria-label="파일" {...props} />,
    );
    expect(normalizeMarkup(got)).toBe(normalizeMarkup(v.html.replace(' data-ui="tree-view"', '')));
  }
  const html = renderToStaticMarkup(<TreeView items={registryItems} />);
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  expect(html).toMatch(
    /^<ul[^>]*role="tree"[^>]*><li role="none"><button[^>]*role="treeitem" aria-level="1" aria-setsize="2" aria-posinset="1" tabindex="0"/,
  );
  expect(html).toMatch(
    /role="treeitem" aria-level="3" aria-setsize="2" aria-posinset="2" tabindex="-1"[^>]*data-leaf=""/,
  );
});

test('the Tab stop: the row last reached while shown, else the shown current row, else the first', () => {
  // keys are the path of labels: /도면/평면도/1층 평면도
  expect(tabStop(registryItems, {}, 'true')).toBe('/도면');
  expect(tabStop(registryItems, {}, 'true', '/도면/평면도/2층 평면도')).toBe(
    '/도면/평면도/2층 평면도',
  );
  // the row last reached was removed, or a branch above it was closed from outside: back to the first
  expect(tabStop(registryItems, {}, 'true', '/도면/사라진 도면')).toBe('/도면');
  expect(tabStop(registryItems, { '/도면/평면도': false }, 'true', '/도면/평면도/2층 평면도')).toBe(
    '/도면',
  );
  expect(tabStop(registryItems, {}, 'false', '/도면/평면도/2층 평면도')).toBe('/도면');
  // a shown current row is where Tab enters; a hidden one is not
  expect(tabStop(items, {}, 'true')).toBe('/도면/평면도/1층 평면도');
  expect(tabStop(items, {}, 'false')).toBe('/도면');
  const html = renderToStaticMarkup(<TreeView items={items} />);
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  expect(html).toMatch(/tabindex="0"[^>]*>.*?1층 평면도/);
});

test('rows whose labels are not text still get one Tab stop and their own keys', () => {
  const jsx: TreeNode[] = [{ label: <b>A</b> }, { label: <b>B</b> }];
  expect(tabStop(jsx, {}, 'true')).toBe('/#0');
  const html = renderToStaticMarkup(<TreeView items={jsx} />);
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
});

test("a row's own props cannot take the tree's roles, level or Tab stop", () => {
  const html = renderToStaticMarkup(
    <TreeView
      items={[
        {
          label: '가',
          rowProps: {
            role: 'link',
            tabIndex: 0,
            className: 'mine',
            style: { color: 'red' },
            'aria-setsize': 9,
          },
        },
        { label: '나', rowProps: { tabIndex: 0 } },
      ]}
    />,
  );
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  expect(html).not.toContain('role="link"');
  expect(html.match(/aria-setsize="2"/g)).toHaveLength(2);
  expect(html).toContain('class="ui-tree-view__row mine"');
  expect(html).toContain('color:red;--_depth:0');
});

test('each row says its place among its siblings, at every level', () => {
  const html = renderToStaticMarkup(<TreeView items={registryItems} />);
  const places = [...html.matchAll(/<span class="ui-tree-view__name">([^<]+)/g)].map((m) => m[1]);
  const sets = [...html.matchAll(/aria-setsize="(\d+)" aria-posinset="(\d+)"/g)].map(
    (m) => `${m[2]}/${m[1]}`,
  );
  expect(places.map((n, k) => `${n} ${sets[k]}`)).toEqual([
    '도면 1/2',
    '평면도 1/2',
    '1층 평면도 1/2',
    '2층 평면도 2/2',
    '단면도 2/2',
    '종단면도 1/1',
    '모형 2/2',
    '1:200 모형 1/1',
  ]);
});
