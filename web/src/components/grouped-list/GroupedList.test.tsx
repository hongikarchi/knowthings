import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  matchRegistry,
  normalizeMarkup,
  propName,
  registryVariants,
  rootOf,
} from '../../lib/catalog/markup';
import { UI } from '../../lib/ui/ui';
import '../../lib/ui/icons';
import { uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';
import { Tag } from '../tag/Tag';
import { GroupedList, type GroupedListGroup } from './GroupedList';

// the registry's own stage, for the combinations its single-prop variants do not hold; behaviours are not wired here
UI.part ??= () => {};
await import('../../lib/ui/topics/basics');
const { listViews } = await import('../../lib/ui/topics/list-views');

const groups: GroupedListGroup[] = [
  {
    id: 'today',
    title: '오늘',
    rows: [
      { id: 'a101', title: '1층 평면도', meta: '14:20' },
      { id: 'a001', title: '배치도', meta: '11:05' },
    ],
  },
  {
    id: 'yesterday',
    title: '어제',
    rows: [
      { id: 's1', title: '종단면도', meta: '17:40' },
      { id: 'e1', title: '정면도', meta: '09:12' },
    ],
  },
  {
    id: 'week',
    title: '지난주',
    rows: [
      { id: 'p1', title: '현장 사진', meta: '12.03' },
      { id: 'p2', title: '모형 사진', meta: '12.02' },
    ],
  },
];
/** The registry's plain rows end with an icon-only ghost button named after the row. */
const more = (t: string) => (
  <Button
    variant="ghost"
    size="s"
    icon="only"
    iconContent={uiIcon('more-vertical')}
    aria-label={`${t} 더 보기`}
  />
);
/** The registry's notes (has-note=true) and the longer meta of its two-line rows. */
const notes: Record<string, string> = {
  today: '12월 14일에 연 것',
  yesterday: '12월 13일에 연 것',
  week: '12월 1일부터 7일까지',
};
const who = ['구조팀이 고침', '설계팀이 고침'];
/** The registry's values at the rows' ends (has-value=true): the files' sizes. */
const values: Record<string, string> = {
  a101: '18.2 MB',
  a001: '4.6 MB',
  s1: '12.9 MB',
  e1: '7.3 MB',
  p1: '126.4 MB',
  p2: '88.0 MB',
};
const sample = (p: Record<string, any>) => (
  <GroupedList
    groups={groups.map((g) => ({
      ...g,
      ...(p['has-note'] === 'true' ? { note: notes[g.id] } : {}),
      rows: g.rows.map((r, k) => ({
        ...r,
        ...(p.lines === 'two' ? { meta: `${r.meta} · ${who[k % 2]}` } : {}),
        ...(p.row === 'plain' ? { action: more(String(r.title)) } : {}),
        ...(p['has-value'] === 'true' ? { value: values[r.id] } : {}),
      })),
    }))}
    aria-label="최근 연 도면"
    {...Object.fromEntries(Object.entries(p).map(([k, x]) => [propName(k), x]))}
  />
);
/** a note's id, which the registry and React each make their own way, written as ID */
const idless = (html: string) => html.replace(/(id|aria-describedby)="[^"]+"/g, '$1="ID"');
/** The registry's grouped list inside its demo frame, from its own root on. */
const own = (html: string) => html.slice(html.indexOf('<div class="ui-grouped-list"'));

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws the list inside a demo frame (div.demo-list-views-frame, which gives it a height), so its
  // root is that frame; every variant is compared from the list's own root in the next test.
  const all = registryVariants('grouped-list').map(
    (v) =>
      Object.entries(v.changed)
        .map(([k, x]) => `${k}=${x}`)
        .join(',') || 'defaults',
  );
  expect(matchRegistry('grouped-list', sample, { skip: all })).toEqual([]);
});

test('every variant matches the registry list inside its demo frame, root and inner markup', () => {
  for (const v of registryVariants('grouped-list')) {
    // data-ui ("grouped-list pick") and data-current are the hooks of UI.init; here opening a group and the current
    // row are React state (ADR-005, "Behaviour"). The registry marks its rows data-pick for the same hook.
    const want = own(v.html)
      .replace(/ data-ui="grouped-list( pick)?"( data-current="true")?/, '')
      .replace(/ data-pick/g, '')
      .replace(/<\/div>$/, '');
    const got = idless(renderToStaticMarkup(sample(v.changed)));
    expect(rootOf(got)).toEqual(rootOf(want));
    expect(got).toBe(idless(want));
  }
});

test('a closed group hides its rows; the current row is marked', () => {
  const html = renderToStaticMarkup(
    <GroupedList groups={[{ ...groups[0]!, expanded: false }, groups[1]!]} defaultSelected="s1" />,
  );
  expect(html).toMatch(
    /aria-expanded="false">오늘<span class="ui-grouped-list__count"><span class="ui-vh"> 2개<\/span><span aria-hidden="true">2<\/span><\/span><\/button><\/h3><div class="ui-grouped-list__rows" hidden="">/,
  );
  expect(html).toMatch(/aria-current="true"><span class="ui-grouped-list__title">종단면도<\/span>/);
});

test('a row may be a link with its own data attributes; a plain row ends with its button and nests none', () => {
  const linked = renderToStaticMarkup(
    <GroupedList
      groups={[
        {
          id: 'g',
          title: '오늘',
          rows: [{ id: 'a', title: '배치도', href: '#a', 'data-kind': 'plan' }],
        },
      ]}
    />,
  );
  expect(linked).toContain(
    '<a class="ui-grouped-list__row" href="#a" data-kind="plan"><span class="ui-grouped-list__title">배치도</span></a>',
  );
  const plain = renderToStaticMarkup(
    <GroupedList
      row="plain"
      groups={[
        {
          id: 'g',
          title: '오늘',
          rows: [{ id: 'a', title: '배치도', meta: '11:05', href: '#a', action: more('배치도') }],
        },
      ]}
    />,
  );
  expect(plain).toContain(
    '<div class="ui-grouped-list__row"><a class="ui-grouped-list__title" href="#a">배치도</a><span class="ui-grouped-list__meta">11:05</span><span class="ui-grouped-list__action"><button',
  );
  // the group head is one button, the row's action the other; neither holds a button
  expect(plain.match(/<button/g)).toHaveLength(2);
  expect(plain).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<button/);
});

test('a head that does not fold is a plain heading, may hold a tag, and its group has a note and data-*', () => {
  const html = idless(
    renderToStaticMarkup(
      <GroupedList
        fold="false"
        groups={[
          {
            id: 'g',
            title: (
              <>
                평면도<span className="ui-tag">승인</span>
              </>
            ),
            note: '구조 검토를 마친 판',
            'data-stage': 'done',
            expanded: false,
            rows: [{ id: 'a', title: '1층 평면도', meta: 'A-101' }],
          },
        ]}
      />,
    ),
  );
  expect(html).toContain('data-fold="false"');
  expect(html).toContain('data-has-note="true"');
  expect(html).toContain(
    '<section class="ui-grouped-list__group" data-stage="done"><h3><span class="ui-grouped-list__head">평면도<span class="ui-tag">승인</span><span class="ui-grouped-list__count"><span class="ui-vh"> 1개</span><span aria-hidden="true">1</span></span></span></h3><p class="ui-grouped-list__note" id="ID">구조 검토를 마친 판</p><div class="ui-grouped-list__rows">',
  );
  // nothing folds it, so it is open even when asked to start closed
  expect(html).not.toContain(' hidden=');
  expect(html).not.toContain('aria-expanded');
});

test('the catalogue cell is what React draws: a static head with a tag and a note, two-line rows, a value and a text button', () => {
  const stage = listViews.items.find((it) => it.id === 'grouped-list')!.stage!({});
  const open = (t: string) => (
    <Button variant="ghost" size="s" aria-label={`${t} 열기`} data-toast="도면을 엽니다">
      열기
    </Button>
  );
  const got = renderToStaticMarkup(
    <GroupedList
      row="plain"
      fold="false"
      lines="two"
      aria-label="최근 연 도면"
      groups={[
        {
          id: 'plans',
          title: (
            <>
              평면도<Tag tone="ok">승인</Tag>
            </>
          ),
          note: '구조 검토를 마친 판',
          rows: [
            {
              id: 'a101',
              title: '1층 평면도',
              meta: 'A-101 · 구조팀이 3일 전 고침, 기둥 위치를 옮기고 계단 폭을 넓힘',
              value: '24.6 MB',
              action: open('1층 평면도'),
            },
            {
              id: 'a102',
              title: '2층 평면도',
              meta: 'A-102 · 설계팀이 오늘 고침',
              value: '8.1 MB',
              action: open('2층 평면도'),
            },
          ],
        },
      ]}
    />,
  );
  const want = own(stage)
    .replace(/ data-ui="grouped-list"/, '')
    .replace(/<\/div>$/, '');
  expect(normalizeMarkup(idless(got))).toBe(normalizeMarkup(idless(want)));
});

test('a count is shown as digits and read with its words, which the caller may change', () => {
  const count = (words: string, digits: number) =>
    `<span class="ui-grouped-list__count"><span class="ui-vh"> ${words}</span><span aria-hidden="true">${digits}</span></span>`;
  const label = (n: number) => `도면 ${n}장`;
  for (const fold of ['true', 'false'] as const)
    expect(
      renderToStaticMarkup(<GroupedList groups={[groups[0]!]} fold={fold} countLabel={label} />),
    ).toContain(count('도면 2장', 2));
});

test("a row's value sits at its end, after the meta and before the action, in tabular figures", () => {
  const html = renderToStaticMarkup(
    <GroupedList
      row="plain"
      groups={[
        {
          id: 'g',
          title: '결제',
          rows: [
            {
              id: 'a',
              title: '설계비',
              meta: '12.01',
              value: '1,200,000원',
              action: more('설계비'),
            },
            { id: 'b', title: '감리비', meta: '12.02' },
          ],
        },
      ]}
    />,
  );
  expect(html).toContain('data-has-value="true"');
  expect(html).toMatch(
    /__meta">12\.01<\/span><span class="ui-grouped-list__value ui-tabular">1,200,000원<\/span><span class="ui-grouped-list__action">/,
  );
  // a row without a value draws no empty slot
  expect(html.match(/ui-grouped-list__value/g)).toHaveLength(1);
  const none = renderToStaticMarkup(
    <GroupedList groups={[{ id: 'g', title: '결제', rows: [] }]} />,
  );
  expect(none).toContain('data-has-value="false"');
});

test('a link row ends with its value too, and an empty value draws nothing', () => {
  const html = renderToStaticMarkup(
    <GroupedList
      groups={[
        {
          id: 'g',
          title: '결제',
          rows: [
            { id: 'a', title: '설계비', href: '#a', value: '1,200,000원' },
            { id: 'b', title: '감리비', value: '' },
          ],
        },
      ]}
    />,
  );
  expect(html).toMatch(
    /<a class="ui-grouped-list__row" href="#a"><span class="ui-grouped-list__title">설계비<\/span><span class="ui-grouped-list__value ui-tabular">1,200,000원<\/span><\/a>/,
  );
  expect(html.match(/ui-grouped-list__value/g)).toHaveLength(1);
  const empty = renderToStaticMarkup(
    <GroupedList
      groups={[{ id: 'g', title: '결제', rows: [{ id: 'b', title: '감리비', value: '' }] }]}
    />,
  );
  expect(empty).toContain('data-has-value="false"');
});

test('values with two-line rows, button and plain, are what the registry draws', () => {
  const entry = listViews.items.find((it) => it.id === 'grouped-list')!;
  for (const row of ['button', 'plain']) {
    const p = {
      header: 'sticky',
      row,
      fold: 'true',
      lines: 'two',
      'has-note': 'false',
      'has-value': 'true',
    };
    const want = own(entry.render!(p))
      .replace(/ data-ui="grouped-list( pick)?"( data-current="true")?/, '')
      .replace(/ data-pick/g, '')
      .replace(/<\/div>$/, '');
    expect(idless(renderToStaticMarkup(sample(p)))).toBe(idless(want));
  }
});

test('a row may lead with an icon, and a group may end with what brings the rest', () => {
  const html = renderToStaticMarkup(
    <GroupedList
      groups={[
        {
          id: 'a',
          title: '오늘',
          count: 20,
          rows: [{ id: '1', title: '배치도', icon: <i>표</i> }],
          more: <button>더 보기</button>,
        },
      ]}
    />,
  );
  expect(html).toContain('<span aria-hidden="true">20</span>');
  expect(html).toContain('<i>표</i><span class="ui-grouped-list__title">배치도</span>');
  expect(html).toContain('<div class="ui-grouped-list__more"><button>더 보기</button></div>');
});
