import { expect, test } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { UI } from '../../lib/ui/ui';
import '../../lib/ui/icons';
import { List, ListItem, listRow, type ListItemProps } from './List';

// the registry's own render, for combinations markup.json does not hold; its behaviours are not wired here
UI.part ??= () => {};
const { basics } = await import('../../lib/ui/topics/basics');

// a drawing's code in the meta is set in mono, as the registry's rows write it
const code = (c: string) => <span className="ui-mono">{c}</span>;

const rows = (state?: 'default' | 'hover' | 'selected' | 'disabled') => [
  <ListItem key="a" meta={code('A-001')}>
    배치도
  </ListItem>,
  <ListItem key="b" meta={code('A-101')} state={state}>
    1층 평면도
  </ListItem>,
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="pick" and data-current are the registry's hooks for UI.init's pick; in React the current row is the
  // caller's state, given to ListItem as `selected`.
  expect(
    matchRegistry('list', (p) => <List {...p}>{rows(p.state)}</List>, {
      ignoreData: ['ui', 'current'],
    }),
  ).toEqual([]);
});

test('a row is the registry row: title, meta and chevron inside the row button', () => {
  const want = registryVariants('list')[0]!
    .html.match(/<li>.*?<\/li>/)![0]
    .replace(' data-pick', '');
  expect(renderToStaticMarkup(<ListItem meta={code('A-001')}>배치도</ListItem>)).toBe(want);
});

test('a row that cannot be chosen is the registry row: aria-disabled, the reason under the title, a lock', () => {
  const want = registryVariants('list')
    .find((v) => v.changed.state === 'disabled')!
    .html.match(/<li>.*?<\/li>/g)![1]!
    .replace(' data-pick', '');
  expect(
    renderToStaticMarkup(
      <ListItem meta={code('A-101')} state="disabled" reason="다른 사람이 고치는 중">
        1층 평면도
      </ListItem>,
    ),
  ).toBe(want);
  // a live row: disabled without a picture state writes aria-disabled alone and stays focusable
  const live = renderToStaticMarkup(
    <ListItem disabled reason="다른 사람이 고치는 중">
      1층 평면도
    </ListItem>,
  );
  expect(live).toContain('aria-disabled="true"');
  expect(live).not.toMatch(/ disabled=""/);
  expect(live).not.toContain('data-state');
});

test('a row that cannot be chosen cannot be pressed, whatever the caller passes', () => {
  let pressed = 0,
    prevented = 0,
    stopped = 0;
  const li = listRow(
    {
      disabled: true,
      type: 'submit',
      onClick: () => pressed++,
      onClickCapture: () => pressed++,
      'aria-disabled': false,
      children: '1층 평면도',
    },
    { row: 'button', lines: 'one' },
    'r',
  ) as ReactElement<{ children: ReactElement<Record<string, any>> }>;
  const button = li.props.children.props;
  // as with a disabled button, the press reaches no handler above the row either
  button.onClick?.({ preventDefault: () => prevented++, stopPropagation: () => stopped++ });
  button.onClickCapture?.({});
  expect([pressed, prevented, stopped]).toEqual([0, 1, 1]);
  expect(button.type).toBe('button');
  expect(button['aria-disabled']).toBe(true);
});

/** The second row the registry draws for some props (any combination), with UI.init's hook left aside and its ids
    written as ID. */
const registryRow = (p: Record<string, string>) => {
  const item = basics.items.find((it) => it.id === 'list')!;
  return idless(
    item.render!({ ...UI.defaults(item), ...p })
      .match(/<li>.*?<\/li>/g)![1]!
      .replace(' data-pick', ''),
  );
};
const idless = (html: string) =>
  normalizeMarkup(html).replace(/(id|aria-describedby)="[^"]+"/g, '$1="ID"');

/** the second row as the component draws it in a list of the given form */
const row = (form: Record<string, string>, props: ListItemProps) =>
  idless(
    renderToStaticMarkup(
      <List {...form}>
        <ListItem meta={code('A-001')}>배치도</ListItem>
        <ListItem {...props} />
      </List>,
    ).match(/<li>.*?<\/li>/g)![1]!,
  );

/** the registry's action: a ghost button of size s, as the caller would pass it */
const action = (more = {}) => (
  <button
    aria-label="1층 평면도 연결"
    type="button"
    className="ui-button"
    data-variant="ghost"
    data-size="s"
    data-icon="none"
    data-state="default"
    {...more}
  >
    연결
  </button>
);

test('a plain row is not a button: a div with its own action at the end', () => {
  const got = row(
    { row: 'plain' },
    { meta: code('A-101'), action: action(), children: '1층 평면도' },
  );
  expect(got).toBe(registryRow({ row: 'plain' }));
  expect(got).toMatch(
    /^<li><div class="ui-list__row">(?:(?!<button).)*<span class="ui-list__action"><button/,
  );
});

test('a plain row passes on what a div has, and leaves off what only a button has', () => {
  const got = row(
    { row: 'plain' },
    {
      meta: code('A-101'),
      type: 'submit',
      name: 'n',
      value: 'v',
      title: '도면',
      onClick: () => {},
      children: '1층 평면도',
    },
  );
  expect(got).toContain('<div class="ui-list__row" title="도면">'); // attributes sorted by normalizeMarkup
  expect(got).not.toMatch(/type=|name=|value=/);
});

test('a plain row that cannot be chosen: its action says so, described by the reason, and does nothing', () => {
  const got = row(
    { row: 'plain' },
    {
      meta: code('A-101'),
      state: 'disabled',
      reason: '다른 사람이 고치는 중',
      action: action(),
      children: '1층 평면도',
    },
  );
  expect(got).toBe(registryRow({ row: 'plain', state: 'disabled' }));
  expect(got).not.toMatch(/<div[^>]*aria-disabled/);
  // a live row: disabled alone, no picture state
  const live = row(
    { row: 'plain' },
    {
      meta: code('A-101'),
      disabled: true,
      reason: '다른 사람이 고치는 중',
      action: action(),
      children: '1층 평면도',
    },
  );
  expect(live).not.toContain('data-state="disabled"');
  expect(live).toMatch(/<span class="ui-list__reason" id="ID">.*aria-describedby="ID"/);
  let pressed = 0,
    stopped = 0;
  const li = listRow(
    {
      disabled: true,
      reason: '까닭',
      action: action({ onClick: () => pressed++ }),
      children: '1층 평면도',
    },
    { row: 'plain', lines: 'one' },
    'r',
  ) as ReactElement<{ children: ReactElement<{ children: any[] }> }>;
  const span = li.props.children.props.children.find(
    (c: any) => c?.props?.className === 'ui-list__action',
  );
  const button = span.props.children.props;
  expect(button['aria-describedby']).toBe('r-why');
  button.onClick({ preventDefault: () => {}, stopPropagation: () => stopped++ });
  expect([pressed, stopped]).toEqual([0, 1]);
});

test('a plain row keeps the current row, and its picture states', () => {
  expect(
    row(
      { row: 'plain' },
      { meta: code('A-101'), selected: true, action: action(), children: '1층 평면도' },
    ),
  ).toContain('<div aria-current="true" class="ui-list__row">');
  for (const state of ['hover', 'selected'] as const)
    expect(
      row(
        { row: 'plain' },
        { meta: code('A-101'), state, action: action(), children: '1층 평면도' },
      ),
    ).toBe(registryRow({ row: 'plain', state }));
});

test('with two lines the meta is under the title, and a row keeps its chevron', () => {
  const meta = <>{code('A-101')} · 구조팀이 3일 전 고침, 기둥 위치를 옮기고 계단 폭을 넓힘</>;
  expect(row({ lines: 'two' }, { meta, children: '1층 평면도' })).toBe(
    registryRow({ lines: 'two' }),
  );
  // under the title, then the reason
  expect(
    row(
      { lines: 'two' },
      { meta, state: 'disabled', reason: '다른 사람이 고치는 중', children: '1층 평면도' },
    ),
  ).toBe(registryRow({ lines: 'two', state: 'disabled' }));
  // a plain row with two lines
  expect(
    row({ row: 'plain', lines: 'two' }, { meta, action: action(), children: '1층 평면도' }),
  ).toBe(registryRow({ row: 'plain', lines: 'two' }));
});

test('a selected row is current', () => {
  expect(renderToStaticMarkup(<ListItem selected>활동</ListItem>)).toContain('aria-current="true"');
});
