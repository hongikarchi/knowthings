import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { StatusTag } from '../status-tag/StatusTag';
import { KanbanBoard, laneName, laneStep, moved, movedText, type KanbanLane } from './KanbanBoard';

/** Each card's action corner holds what the caller gives (the registry's sample: a kebab and its lane menu); it is
    compared as the corner, its content put aside. */
const ACTION = 'ACTION';
const card = (id: string, title: string) => ({ id, title, action: ACTION });
const lanes: KanbanLane[] = [
  { id: 'todo', title: '할 일', cards: [card('site', '배치 수정'), card('model', '모형 사진')] },
  { id: 'doing', title: '하는 중', cards: [card('section', '단면 상세')] },
  { id: 'done', title: '끝', cards: [card('plan', '1층 평면도')] },
];
const sample = (p: Record<string, any>) => <KanbanBoard defaultLanes={lanes} {...p} />;
/** The board with the hint's id (UI.uid there, useId here) written the same, and the action corners' content set
    aside. */
const same = (html: string) =>
  normalizeMarkup(
    html
      .replace(' data-ui="kanban"', '')
      .replace(
        /(<span class="ui-kanban-board__action">)<span data-ui="mi-pop">.*?<\/div><\/span>(<\/span>)/g,
        `$1${ACTION}$2`,
      )
      .replace(/(id|aria-describedby)="[^"]*"/g, '$1="hint"'),
  );

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="kanban" is the hook of UI.init; moving the cards is React state here (ADR-005, "Behaviour").
  expect(matchRegistry('kanban-board', sample, { ignoreData: ['ui'] })).toEqual([]);
});

test('every variant is the registry board: lanes, heads with counts, cards with their corners, hint and live line', () => {
  for (const v of registryVariants('kanban-board'))
    expect(same(renderToStaticMarkup(sample(v.changed)))).toBe(same(v.html));
});

test('no button or link is inside the open control: the action corner is its sibling', () => {
  const html = renderToStaticMarkup(
    <KanbanBoard
      defaultLanes={[
        {
          id: 'todo',
          title: '할 일',
          cards: [
            { id: 'a', title: '배치 수정', action: <button type="button">더 보기</button> },
            { id: 'b', title: '모형 사진', href: '/b', action: <a href="/x">x</a> },
          ],
        },
      ]}
    />,
  );
  const controls = [
    ...html.matchAll(/<(button|a) [^>]*class="ui-kanban-board__open"[^>]*>(.*?)<\/\1>/g),
  ];
  expect(controls).toHaveLength(2);
  for (const [, , inner] of controls) expect(inner).not.toMatch(/<(button|a)[\s>]/);
  expect(html).toContain(
    '<span class="ui-kanban-board__action"><button type="button">더 보기</button></span>',
  );
});

test('a card with href opens as a link, with its target and rel', () => {
  const html = renderToStaticMarkup(
    <KanbanBoard
      defaultLanes={[
        {
          id: 'todo',
          title: '할 일',
          cards: [{ id: 'a', title: '배치 수정', href: '/a', target: '_blank', rel: 'noopener' }],
        },
      ]}
    />,
  );
  expect(html).toMatch(
    /<a class="ui-kanban-board__open" draggable="false" aria-describedby="[^"]+" aria-keyshortcuts="Shift\+ArrowLeft Shift\+ArrowRight" href="\/a" target="_blank" rel="noopener">배치 수정<\/a>/,
  );
  expect(html).not.toContain('ui-kanban-board__action');
});

test('a controlled board draws the lanes it is given', () => {
  const html = renderToStaticMarkup(
    <KanbanBoard lanes={[{ ...lanes[0]!, cards: [] }, lanes[1]!]} onMove={() => {}} />,
  );
  expect(html).toMatch(
    /aria-label="할 일"><h3 class="ui-kanban-board__head">할 일<span class="ui-kanban-board__count">0<\/span>/,
  );
  expect(html).not.toContain('배치 수정');
});

test('each card is described by the hint the board writes', () => {
  const html = renderToStaticMarkup(sample({}));
  const id = /<p class="ui-vh" id="([^"]+)">/.exec(html)![1]!;
  const described = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1]);
  expect(described).toHaveLength(4);
  expect(new Set(described)).toEqual(new Set([id]));
});

test("an action given as a function is handed the card's lane, the lanes and moveTo", () => {
  const seen: string[] = [];
  const html = renderToStaticMarkup(
    <KanbanBoard
      defaultLanes={lanes.map((l) => ({
        ...l,
        cards: l.cards.map((c) => ({
          ...c,
          action: ({ lane, lanes: all, moveTo }) => {
            seen.push(`${c.id}@${lane.id}/${all.length}/${typeof moveTo}`);
            return <button type="button">{lane.title}</button>;
          },
        })),
      }))}
    />,
  );
  expect(seen).toEqual([
    'site@todo/3/function',
    'model@todo/3/function',
    'section@doing/3/function',
    'plan@done/3/function',
  ]);
  expect(html).toContain(
    '<span class="ui-kanban-board__action"><button type="button">하는 중</button></span>',
  );
});

test('a move puts the card at the end of the other lane; to its own lane, or an unknown one, nothing moves', () => {
  const to = moved(lanes, 'site', 'done');
  expect(to.map((l) => l.cards.map((c) => c.id))).toEqual([
    ['model'],
    ['section'],
    ['plan', 'site'],
  ]);
  expect(moved(lanes, 'site', 'todo')).toBe(lanes);
  expect(moved(lanes, 'site', 'nowhere')).toBe(lanes);
  expect(moved(lanes, 'ghost', 'done')).toBe(lanes);
});

test('only Shift with the left or right arrow asks for a step', () => {
  const k = (
    key: string,
    more: Partial<Record<'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey', boolean>> = {},
  ) => laneStep({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...more });
  expect(k('ArrowLeft', { shiftKey: true })).toBe(-1);
  expect(k('ArrowRight', { shiftKey: true })).toBe(1);
  expect(k('ArrowRight')).toBe(0);
  expect(k('ArrowRight', { shiftKey: true, altKey: true })).toBe(0);
  expect(k('ArrowRight', { shiftKey: true, metaKey: true })).toBe(0);
  expect(k('ArrowUp', { shiftKey: true })).toBe(0);
});

test('a lane head can be a part, with its name in words for a screen reader', () => {
  const html = renderToStaticMarkup(
    <KanbanBoard
      defaultLanes={[
        {
          id: 'todo',
          title: <StatusTag status="todo">할 일</StatusTag>,
          label: '할 일',
          cards: [],
        },
        { id: 'done', title: '끝', cards: [] },
      ]}
    />,
  );
  expect(html).toMatch(
    /<section class="ui-kanban-board__lane" aria-label="할 일"><h3 class="ui-kanban-board__head"><span class="ui-status-tag" data-status="todo"><svg[^]*?<\/svg>할 일<\/span><span class="ui-kanban-board__count">0<\/span><\/h3>/,
  );
  expect(html).toContain('<section class="ui-kanban-board__lane" aria-label="끝">');
});

test("a move is read out with the lane's name in words, or its place when a part came without one", () => {
  const card = { id: 'a', title: '배치 수정' };
  const tag: KanbanLane = {
    id: 'doing',
    title: <StatusTag status="doing" />,
    label: '하는 중',
    cards: [],
  };
  expect(movedText(card, tag, 1)).toBe('배치 수정: 하는 중(으)로 옮김');
  expect(
    movedText(
      { ...card, title: <b>배치</b>, 'aria-label': '배치 수정' },
      { id: 'x', title: '끝', cards: [] },
      2,
    ),
  ).toBe('배치 수정: 끝(으)로 옮김');
  // a part without a label is refused by the type; at run time the lane is named by its place
  // @ts-expect-error a lane whose title is a part needs its label
  const refused: KanbanLane = { id: 'z', title: <b>끝</b>, cards: [] };
  expect(refused.id).toBe('z');
  const bare = {
    id: 'y',
    title: <StatusTag status="closed" />,
    cards: [],
  } as unknown as KanbanLane;
  expect(laneName(bare, 2)).toBe('3번째 칸');
});
