/* Topic: 목록 보기 (List views). Registry and behaviour; the look is in list-views.css.
   Ways to lay out many things of one kind: rows, tiles, columns by state, a line in time, a tree.
   The rows, the table head and the tree are drawn the way the office's desktop tool draws its file
   list, its tables and its layer tree. Every sample is a piece of a screen and works when pressed. */
import { UI, type Topic, type El, type Props } from '../ui';
import { treeMove } from '../tree-keys';

const { icon, attrs, pic, $, $$, on } = UI;

const files: [string, string, string, string][] = [
  ['배치도', 'A-001', '12.03', 'site'],
  ['1층 평면도', 'A-101', '12.05', 'plan'],
  ['종단면도', 'A-201', '12.08', 'section'],
  ['2층 평면도', 'A-102', '12.09', 'plan'],
  ['정면도', 'A-301', '12.10', 'section'],
  ['현장 사진', 'P-014', '12.10', 'site'],
];
const forced = (i: number, p: Props) =>
  i === 1 && p.state && p.state !== 'default' ? ` data-state="${p.state}"` : '';

/* list view: a head of column names, then one row per thing */
const listView = (
  p: Props,
  n = 3,
) => `<div ${attrs('list-view', p)} data-ui="pick" data-current="true">
    <div class="ui-list-view__head" aria-hidden="true"><span>이름</span><span>번호</span><span>고친 날</span></div>
    ${files
      .slice(0, n)
      .map(
        (f, i) =>
          `<button type="button" class="ui-list-view__row" data-pick${forced(i, p)}>${icon('file')}<span class="ui-list-view__name">${f[0]}</span><span class="ui-list-view__no">${f[1]}</span><span class="ui-list-view__date">${f[2]}</span></button>`,
      )
      .join('')}</div>`;

/* grid view: the same things as tiles of one size */
const gridView = (p: Props, n = 6) =>
  `<div ${attrs('grid-view', p)} data-ui="pick" data-current="true">${files
    .slice(0, n)
    .map(
      (f, i) =>
        `<button type="button" class="ui-grid-view__tile" data-pick${forced(i, p)}><span class="ui-grid-view__pic">${pic(f[3])}</span><span class="ui-grid-view__name">${f[0]}</span></button>`,
    )
    .join('')}</div>`;

/* masonry: tiles of their own height in columns; a new tile goes to the shortest column */
const heights = [3, 1.75, 2.5, 2, 3.25, 1.5];
const brick = (i: number, extra = '') =>
  `<span class="ui-masonry__tile"${extra} style="--_h:${heights[i % heights.length]}rem">${pic(files[i % files.length]![3])}</span>`;
const masonry = (p: Props) => {
  const cols = Number(p.columns);
  return `<div ${attrs('masonry', p)}>${Array.from(
    { length: cols },
    (_, c) =>
      `<div class="ui-masonry__col">${[0, 1, 2].map((r) => brick(r * cols + c)).join('')}</div>`,
  ).join('')}</div>`;
};

/* carousel: a strip of cards that turns one card at a time */
const carousel = (
  p: Props,
) => `<div ${attrs('carousel', p)} data-ui="carousel" role="region" aria-roledescription="carousel" aria-label="도면 넘겨 보기">
    <div class="ui-carousel__track" tabindex="0">${files
      .slice(0, 5)
      .map(
        (f, i) =>
          `<figure class="ui-carousel__card" aria-label="${i + 1} / 5"><span class="ui-carousel__pic">${pic(f[3])}</span><figcaption>${f[0]}</figcaption></figure>`,
      )
      .join('')}</div>
    ${p.controls === 'arrows' ? `<button type="button" class="ui-carousel__step" data-step="-1" aria-label="이전">${icon('chevron-left')}</button><button type="button" class="ui-carousel__step" data-step="1" aria-label="다음">${icon('chevron-right')}</button>` : ''}
    <div class="ui-carousel__dots" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<i${i === 0 ? ' data-on' : ''}></i>`).join('')}</div></div>`;

/* kanban board: one column per state, all in one row whatever their number (on a narrow board one lane wide, scrolled
   sideways lane by lane). A card is a box (div, draggable) holding its open control, a button or a link
   stretched over the box, and beside it, never inside it, its action corner: here a kebab whose menu moves the card to
   a lane. A press opens the card; Shift with the left or right arrow on it moves it a lane (the hint each card is
   described by says so), and the move is read out in the polite line at the end. */
const lanes: [string, [string][]][] = [
  ['할 일', [['배치 수정'], ['모형 사진']]],
  ['하는 중', [['단면 상세']]],
  ['끝', [['1층 평면도']]],
];
/* the menu opens in the top layer (mi-pop, menu-icons.ts), so the cell it stands in does not cut it */
const kanbanMenu = (t: string, c: number, id = UI.uid('kanban-menu')) =>
  `<span data-ui="mi-pop"><button type="button" ${attrs('kebab', { size: 's', state: 'default' })} aria-label="${t}: 칸 옮기기" popovertarget="${id}" aria-haspopup="menu" aria-expanded="false">${icon('more-vertical')}</button><div class="ui-float demo-mi-pop" id="${id}" popover role="menu" aria-label="칸" data-align="end">${lanes
    .map(
      ([name], i) =>
        `<button type="button" class="ui-opt" role="menuitemradio" aria-checked="${i === c}" data-lane="${i}">${name}</button>`,
    )
    .join('')}</div></span>`;
const kanban = (p: Props) => {
  const hint = UI.uid('kanban-hint');
  return `<div ${attrs('kanban-board', p)} data-ui="kanban"><div class="ui-kanban-board__lanes">${lanes
    .map(
      ([name, cards], c) =>
        `<section class="ui-kanban-board__lane" aria-label="${name}"><h3 class="ui-kanban-board__head">${name}<span class="ui-kanban-board__count">${cards.length}</span></h3><div class="ui-kanban-board__cards">${cards
          .map(
            ([t], k) =>
              `<div class="ui-kanban-board__card" draggable="true"${p.state === 'dragging' && c === 0 && k === 0 ? ' data-state="dragging"' : ''}><button type="button" class="ui-kanban-board__open" draggable="false" aria-describedby="${hint}" aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight">${t}</button><span class="ui-kanban-board__action">${kanbanMenu(t, c)}</span></div>`,
          )
          .join('')}</div></section>`,
    )
    .join(
      '',
    )}</div><p class="ui-vh" id="${hint}">Shift와 왼쪽, 오른쪽 화살표로 칸을 옮깁니다.</p><p class="ui-vh" aria-live="polite"></p></div>`;
};

/* timeline: what happened, newest first, on one line */
const events = [
  ['12.10', '도면 3장 올림', '김'],
  ['12.08', '중간 회의', '이'],
  ['12.03', '착수', '박'],
];
const timeline = (p: Props) =>
  p.orientation === 'horizontal'
    ? `<ol ${attrs('timeline', p)}>${events
        .slice()
        .reverse()
        .map(
          ([d, t], i) =>
            `<li${i === 2 ? ' data-latest' : ''}><i class="ui-timeline__dot"></i><span class="ui-timeline__time">${d}</span><span class="ui-timeline__text">${t}</span></li>`,
        )
        .join('')}</ol>`
    : `<ol ${attrs('timeline', p)}>${events.map(([d, t, who], i) => `<li${i === 0 ? ' data-latest' : ''}><span class="ui-timeline__time">${d}</span><i class="ui-timeline__dot"></i><span class="ui-timeline__text">${t}<span class="ui-timeline__who">${who}</span></span></li>`).join('')}</ol>`;

/* change entry: one change of one thing, when and by whom, then per field the value before and after.
   Before sits on the danger ground and is struck, after on the ok ground; an arrow (inline) or a sign (stacked)
   says which is which, so the grounds never speak alone. A field that was empty before, or is empty after,
   shows a dash. The head is a <summary>: the fields fold away under it. */
type Change = [string, string, string, boolean?];
const changes: Change[] = [
  ['축척', '1:100', '1:200', true],
  ['상태', '진행 중', '완료'],
  ['검토 의견', '', '배치 다시 볼 것'],
];
const changeEntry = (
  p: Props,
  {
    who = '김',
    name = '김설계',
    time = '12.14 15:20',
    at = '2026-12-14T15:20',
    rows = changes,
  } = {},
) => {
  const v = { layout: 'inline', expanded: 'true', state: 'default', ...p };
  const val = (cls: string, t: string, mono?: boolean) =>
    `<span class="ui-vh">${cls === 'before' ? '전' : '후'} </span><${cls === 'before' ? 'del' : 'ins'} class="ui-change-entry__${cls}${mono ? ' ui-mono' : ''}">${t}</${cls === 'before' ? 'del' : 'ins'}>`;
  const field = ([k, a, b, mono]: Change) =>
    `<div class="ui-change-entry__field"><dt>${k}</dt><dd>${
      v.layout === 'stacked'
        ? `<span class="ui-change-entry__line"><i aria-hidden="true">−</i>${val('before', a, mono)}</span><span class="ui-change-entry__line"><i aria-hidden="true">+</i>${val('after', b, mono)}</span>`
        : `${val('before', a, mono)}${icon('arrow-right', 's')}${val('after', b, mono)}`
    }</dd></div>`;
  return `<details ${attrs('change-entry', v)}${v.expanded === 'true' ? ' open' : ''}><summary class="ui-change-entry__head"${v.state === 'hover' ? ' data-state="hover"' : ''}><span class="ui-change-entry__who" aria-hidden="true">${who}</span><b>${name}</b><span class="ui-change-entry__count">필드 ${rows.length}개</span><time class="ui-change-entry__time" datetime="${at}">${time}</time>${icon('chevron-down', 's')}</summary><dl class="ui-change-entry__fields">${rows.map(field).join('')}</dl></details>`;
};

/* tree view: rows that open the rows under them, indented one step per level. Each row is a treeitem (a button with
   its aria-level; a branch says aria-expanded and is followed by its role="group"); the li around it is no list item.
   One row is the tree's Tab stop (tabindex 0, the first at the start); the arrow keys move among the rows, and a
   letter goes to the next row whose name starts with it. A tree is named (aria-label). It navigates rather than
   selects: the picked leaf is aria-current. Each row says its place among its siblings (aria-posinset of
   aria-setsize), since its group is a sibling of the row, not inside it, and a screen reader is not left to count. */
const node = (
  name: string,
  depth: number,
  [pos, size]: [number, number],
  kids?: string | null,
  open?: boolean | number,
  count?: number,
  sel?: string,
  tab?: boolean,
) =>
  kids
    ? `<li role="none"><button type="button" class="ui-tree-view__row" role="treeitem" aria-level="${depth + 1}" aria-setsize="${size}" aria-posinset="${pos}" tabindex="${tab ? 0 : -1}" style="--_depth:${depth}" aria-expanded="${open}"${sel || ''}><span class="ui-tree-view__chev">${icon('chevron-right')}</span>${icon('folder')}<span class="ui-tree-view__name">${name}</span><span class="ui-tree-view__count">${UI.countWords(count!)}</span></button><ul role="group"${open ? '' : ' hidden'}>${kids}</ul></li>`
    : `<li role="none"><button type="button" class="ui-tree-view__row" role="treeitem" aria-level="${depth + 1}" aria-setsize="${size}" aria-posinset="${pos}" tabindex="-1" data-leaf style="--_depth:${depth}"${sel || ''}><span class="ui-tree-view__chev"></span>${icon('file')}<span class="ui-tree-view__name">${name}</span></button></li>`;
/* a tree's rows as data; each row's place among its siblings is worked out from its list */
type TreeRow = {
  name: string;
  kids?: TreeRow[];
  open?: boolean;
  count?: number;
  sel?: string;
  tab?: boolean;
};
const nodes = (list: TreeRow[], depth: number): string =>
  list
    .map((t, i) =>
      node(
        t.name,
        depth,
        [i + 1, list.length],
        t.kids ? nodes(t.kids, depth + 1) : null,
        t.open,
        t.count,
        t.sel,
        t.tab,
      ),
    )
    .join('');
const treeView = (p: Props) => {
  const s = p.state !== 'default' ? ` data-state="${p.state}"` : '';
  const open = p.expanded === 'true';
  return `<ul ${attrs('tree-view', p)} role="tree" aria-label="파일" data-ui="tree-view">${nodes(
    [
      {
        name: '도면',
        open: true,
        count: 3,
        tab: true,
        kids: [
          {
            name: '평면도',
            open,
            count: 2,
            kids: [{ name: '1층 평면도', sel: s }, { name: '2층 평면도' }],
          },
          { name: '단면도', open: false, count: 1, kids: [{ name: '종단면도' }] },
        ],
      },
      { name: '모형', open: false, count: 1, kids: [{ name: '1:200 모형' }] },
    ],
    0,
  )}</ul>`;
};

/* grouped list: rows under headings that stay on top while their rows scroll */
const groups: [string, [string, string][]][] = [
  [
    '오늘',
    [
      ['1층 평면도', '14:20'],
      ['배치도', '11:05'],
    ],
  ],
  [
    '어제',
    [
      ['종단면도', '17:40'],
      ['정면도', '09:12'],
    ],
  ],
  [
    '지난주',
    [
      ['현장 사진', '12.03'],
      ['모형 사진', '12.02'],
    ],
  ],
];
/* what each group's note says, under its head (has-note=true) */
const groupNotes: Record<string, string> = {
  오늘: '12월 14일에 연 것',
  어제: '12월 13일에 연 것',
  지난주: '12월 1일부터 7일까지',
};
/* the longer meta of a two-line row: which team last changed it */
const groupWho = ['구조팀이 고침', '설계팀이 고침'];
/* the value at each row's end (has-value=true): the file's size */
const groupValues: Record<string, string> = {
  '1층 평면도': '18.2 MB',
  배치도: '4.6 MB',
  종단면도: '12.9 MB',
  정면도: '7.3 MB',
  '현장 사진': '126.4 MB',
  '모형 사진': '88.0 MB',
};
/* row=button: each row is a button (it opens the thing; a row the caller gives a place to is an <a> instead, drawn by
   the React component). row=plain: the row is a div, and what is pressed is the button part in __action at its end,
   so no button sits inside another. fold names what the head can do (expanded is the state of one group): with
   fold=false the head is a plain heading that does not close its group. A note sits under its head and stays when its
   group is closed; a fold button is described by it. The count shows its digits and is read with its words (3개), so a
   heading is not read as a bare number; the words come first, with their space, and the digits are left out of a
   copy. lines=two: the meta goes under the title, in the text face, up to
   two lines (the title stays one line, cut with an ellipsis). has-value: a value at the row's end, after the title
   and its meta and before the action (an amount, a size), right-aligned in tabular figures (ui-tabular) as the
   numbers of a table are, so the values of stacked rows line up. data-has-note, data-has-value and data-fold are for
   pictures: what is drawn decides them, and no rule reads them. */
const groupedList = (
  p: Props,
  data = groups,
  opt: {
    notes?: Record<string, string>;
    heads?: Record<string, string>;
    who?: string[];
    values?: Record<string, string>;
    action?: (t: string) => string;
  } = {},
) => {
  const plain = p.row === 'plain';
  const two = p.lines === 'two';
  const fold = p.fold !== 'false';
  const notes = opt.notes || (p['has-note'] === 'true' ? groupNotes : {});
  const who = opt.who || groupWho;
  const values = opt.values || (p['has-value'] === 'true' ? groupValues : {});
  const row = (t: string, m: string, k: number) => {
    const meta = `<span class="ui-grouped-list__meta">${two ? `${m} · ${who[k % who.length]}` : m}</span>`;
    const text = two
      ? `<span class="ui-grouped-list__text"><span class="ui-grouped-list__title">${t}</span>${meta}</span>`
      : `<span class="ui-grouped-list__title">${t}</span>${meta}`;
    const value = values[t]
      ? `<span class="ui-grouped-list__value ui-tabular">${values[t]}</span>`
      : '';
    return plain
      ? `<div class="ui-grouped-list__row">${text}${value}<span class="ui-grouped-list__action">${opt.action ? opt.action(t) : UI.button({ variant: 'ghost', size: 's', icon: 'only', glyph: 'more-vertical', label: `${t} 더 보기` })}</span></div>`
      : `<button type="button" class="ui-grouped-list__row" data-pick>${text}${value}</button>`;
  };
  const head = (h: string, n: number, note: string) => {
    const inner = `${h}${opt.heads?.[h] || ''}<span class="ui-grouped-list__count">${UI.countWords(n)}</span>`;
    return fold
      ? `<button type="button" class="ui-grouped-list__head" aria-expanded="true"${note ? ` aria-describedby="${note}"` : ''}>${inner}</button>`
      : `<span class="ui-grouped-list__head">${inner}</span>`;
  };
  const drawn = {
    ...p,
    fold: fold ? 'true' : 'false',
    'has-note': data.some(([h]) => notes[h]) ? 'true' : 'false',
    'has-value': data.some(([, rows]) => rows.some(([t]) => values[t])) ? 'true' : 'false',
  };
  return `<div ${attrs('grouped-list', drawn)} data-ui="grouped-list${plain ? '' : ' pick'}"${plain ? '' : ' data-current="true"'} tabindex="0" role="region" aria-label="최근 연 도면">${data
    .map(([h, rows]) => {
      const note = notes[h] ? UI.uid('grouped-note') : '';
      return `<section class="ui-grouped-list__group"><h3>${head(h, rows.length, note)}</h3>${note ? `<p class="ui-grouped-list__note" id="${note}">${notes[h]}</p>` : ''}<div class="ui-grouped-list__rows">${rows.map(([t, m], k) => row(t, m, k)).join('')}</div></section>`;
    })
    .join('')}</div>`;
};

/* checklist: things to tick off, and how many are done. emphasis=remaining makes the lines not yet ticked lead. */
const todo = [
  ['도면 번호 맞추기', true],
  ['축척 표시', true],
  ['설명서 1부', false],
];
const checklist = (
  p: Props,
) => `<div ${attrs('checklist', p)} data-ui="checklist">${p.progress === 'true' ? `<p class="ui-checklist__head"><b>제출 준비</b><span class="ui-checklist__count"><span data-count>2/3</span><i class="ui-checklist__bar"><i style="width:67%"></i></i></span><span class="ui-checklist__done" hidden>${icon('check')}다 했습니다</span></p>` : ''}
    <ul class="ui-checklist__items">${todo.map(([t, d]) => `<li><label class="ui-checkbox"><input type="checkbox"${d ? ' checked' : ''}><span class="ui-checkbox__box"></span><span class="ui-checklist__text">${t}</span></label></li>`).join('')}</ul></div>`;

/* consent list: what a person allows, one row each: the form's checkbox, a name and one line of why.
   With all="true" a first row stands for the rest (the form's check-all). Nothing is ticked at the start. */
const consents: [string, string][] = [
  ['사진과 파일', '도면과 사진을 올릴 때 씁니다'],
  ['알림', '검토가 끝나면 알려 드립니다'],
  ['위치', '현장 사진에 찍은 곳을 적습니다'],
];
/* the cell sample leaves the head out to fit its cell (a frame that scrolls); the group keeps its name as aria-label */
const consentRow = ([t, d]: [string, string], need = false) =>
  `<li><label class="ui-checkbox ui-consent-list__item"${need ? ' data-required="true"' : ''}><input type="checkbox"${need ? ' checked aria-disabled="true"' : ''}><span class="ui-checkbox__box"></span><span class="ui-consent-list__text"><span class="ui-consent-list__title">${t}${need ? '<span class="ui-required-mark" data-type="word">필수</span>' : ''}</span><span class="ui-consent-list__desc">${d}</span></span></label></li>`;
const consentList = (p: Props, rows = consents, head = true) =>
  `<fieldset ${attrs('consent-list', p)} data-ui="consent-list${p.all === 'true' ? ' check-all' : ''}"${head ? '><legend class="ui-consent-list__head">권한 허용</legend>' : ' aria-label="권한 허용">'}${p.all === 'true' ? `<label class="ui-checkbox ui-consent-list__all"><input type="checkbox"><span class="ui-checkbox__box"></span><span>모두 허용</span></label>` : ''}<ul class="ui-consent-list__items">${rows.map((r, k) => consentRow(r, k === 0 && p.required === 'true')).join('')}</ul></fieldset>`;

export const listViews: Topic = {
  id: 'list-views',
  ko: '목록 보기',
  en: 'List views',
  group: 'parts',
  note: '같은 종류 여럿을 늘어놓는 방법',
  items: [
    {
      id: 'list-view',
      ko: '리스트 뷰',
      en: 'List view',
      also: ['목록형 보기', '자세히 보기', '디테일 뷰'],
      keywords: [
        '한 줄에 하나씩 늘어선 파일',
        '이름 번호 날짜가 줄마다',
        '탐색기 자세히 보기',
        '머리줄이 있는 목록',
      ],
      use: '여럿을 이름과 정보로 훑어볼 때.',
      diff: {
        list: '열이 있는 여러 줄 보기',
        'grid-view': '그림 대신 글줄',
        table: '줄 하나가 곧 하나의 물건',
      },
      props: { density: ['regular', 'compact'], state: ['default', 'hover', 'selected'] },
      labels: { regular: '보통', compact: '촘촘히' },
      parts: { 머리줄: 'header', 줄: 'row', 아이콘: 'icon', 이름: 'name', 곁글: 'meta' },
      tokens: [
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/body',
        'type/label',
        'font/mono',
        'space/2',
        'space/3',
        'size/control-s',
        'size/row',
        'size/hit-touch',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => listView(p),
      stage: (p) =>
        `<div class="demo-list-views-frame">${listView({ ...p, density: 'compact' }, 2)}</div>`,
    },
    {
      id: 'grid-view',
      ko: '그리드 뷰',
      en: 'Grid view',
      also: ['격자 보기', '썸네일 보기', '갤러리 보기'],
      keywords: ['같은 크기 그림 칸이 줄 맞춰', '썸네일 바둑판', '사진첩 모양', '그림 아래 이름'],
      use: '그림으로 알아보는 것을 고를 때.',
      diff: {
        masonry: '칸 높이가 모두 같다',
        'bento-grid': '칸 크기가 모두 같다',
        'list-view': '글줄 대신 그림 칸',
      },
      props: { size: ['m', 's'], state: ['default', 'hover', 'selected'] },
      labels: { m: '보통', s: '작게' },
      parts: { 칸: 'tile', 그림: 'thumbnail', 이름: 'name' },
      /* the tiles are the main content; each tile is given its thumbnail and name */
      slots: { children: 'tile' },
      tokens: [
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink',
        'color/line',
        'type/label',
        'type/small',
        'space/1',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => gridView(p),
      stage: (p) => `<div class="demo-list-views-frame" data-pad>${gridView(p)}</div>`,
    },
    {
      id: 'masonry',
      ko: '메이슨리',
      en: 'Masonry',
      also: ['벽돌 쌓기', '핀터레스트 레이아웃', '워터폴'],
      keywords: [
        '높이가 제각각인 그림이 빈틈없이',
        '벽돌처럼 쌓인 사진',
        '세로로 엇갈린 칸',
        '핀터레스트 모양',
      ],
      use: '비율이 제각각인 그림을 자르지 않고 보일 때.',
      diff: { 'grid-view': '칸 높이가 그림마다 다르다', 'bento-grid': '정해 둔 틀 없이 쌓인다' },
      props: { columns: ['3', '2'] },
      labels: { columns: '기둥 수', 3: '셋', 2: '둘' },
      parts: { 기둥: 'column', 칸: 'tile' },
      tokens: ['color/line', 'space/2', 'radius/m', 'line/hair', 'motion/slow', 'motion/ease'],
      wide: true,
      render: (p) => `<div class="demo-list-views-frame">${masonry(p)}</div>`,
      stage: (p) =>
        `<div class="demo-list-views-frame" data-ui="list-views-masonry">${masonry(p)}<button type="button" class="ui-button demo-list-views-add" data-size="s">${icon('plus')}그림</button></div>`,
    },
    {
      id: 'carousel',
      ko: '캐러셀',
      en: 'Carousel',
      also: ['슬라이더', '회전목마', '카드 슬라이드'],
      keywords: [
        '옆으로 넘기는 카드 줄',
        '양옆 화살표로 넘김',
        '아래 점이 있는 슬라이드',
        '다음 카드가 살짝 보임',
      ],
      use: '같은 무게의 몇 장을 한 자리에서 넘겨 볼 때.',
      diff: { 'page-dots': '점이 아니라 넘기는 판 전체', 'grid-view': '한 번에 한두 장만 보인다' },
      props: { controls: ['arrows', 'dots'] },
      labels: { controls: '넘기는 법', arrows: '화살표', dots: '점만' },
      parts: { 판: 'track', 카드: 'slide', 화살표: 'arrows', 점: 'page-dots' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/line',
        'color/line-control',
        'type/label',
        'space/2',
        'space/3',
        'size/control-s',
        'radius/m',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => carousel(p),
    },
    {
      id: 'kanban-board',
      ko: '칸반 보드',
      en: 'Kanban board',
      also: ['칸반', '보드 뷰', '작업 보드'],
      keywords: [
        '할 일 하는 중 끝 세 기둥',
        '카드를 끌어 옆 기둥으로 옮김',
        '카드를 누르면 열림',
        '상태별 세로 줄',
        '포스트잇 보드',
      ],
      use: '일의 상태를 기둥으로 나눠 옮겨 가며 볼 때. 카드를 누르면 그 일이 열리고, 옮기기는 끌기, 키보드(Shift와 왼쪽, 오른쪽 화살표), 카드 끝 메뉴로 한다.',
      rules: [
        '카드를 누르면 연다. 누르기로 옮기지 않는다.',
        '카드 끝 버튼은 카드의 주 버튼 옆에 둔다. 버튼 안에 버튼을 넣지 않는다.',
      ],
      diff: {
        'list-view': '상태마다 기둥이 따로',
        checklist: '끝남만이 아니라 여러 상태',
        'status-tag': '항목 하나에 붙는 상태 표가 아니라 상태별 기둥',
      },
      props: { state: ['default', 'dragging'] },
      labels: { dragging: '끄는 중' },
      parts: {
        기둥: 'lane',
        머리: 'lane-header',
        수: 'count',
        카드: 'card',
        '카드 제목': 'title',
        '카드 끝 버튼': 'action',
      },
      /* slots: none on the board; the lanes come from a data prop, each card with its title and its action */
      slots: {},
      /* the sample's action corner: a kebab whose menu opens in the top layer (mi-pop) */
      needs: ['menu-icons'],
      tokens: [
        'color/surface',
        'color/ground-2',
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/focus',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'size/control-s',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => kanban(p),
    },
    {
      id: 'timeline',
      ko: '타임라인',
      en: 'Timeline',
      also: ['연혁', '활동 기록', '히스토리'],
      keywords: ['세로 선에 점이 이어짐', '날짜 순으로 쌓인 기록', '언제 무엇을 했나', '연혁 표'],
      use: '일어난 일을 시간 순으로 보일 때.',
      diff: {
        'step-indicator': '앞으로 할 단계가 아니라 지난 일',
        'list-view': '시간이 줄을 잇는다',
      },
      props: { orientation: ['vertical', 'horizontal'] },
      labels: { vertical: '세로', horizontal: '가로' },
      parts: { 선: 'line', 점: 'dot', 때: 'time', 내용: 'content' },
      /* slots: none; the entries come from a data prop, each with its time and content */
      slots: {},
      tokens: [
        'color/surface',
        'color/hover',
        'color/ink',
        'color/ink-3',
        'color/line',
        'type/body',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'radius/pill',
        'line/hair',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => timeline(p),
      stage: (p) =>
        `<div class="demo-list-views-frame" data-ui="list-views-timeline"><div class="demo-list-views-bar"><b>기록</b><button type="button" class="ui-button" data-size="s">${icon('plus')}남기기</button></div>${timeline(p)}</div>`,
    },
    {
      id: 'change-entry',
      ko: '변경 기록 한 줄',
      en: 'Change entry',
      also: ['변경 이력', '수정 기록', '감사 기록'],
      keywords: [
        '바뀌기 전과 후가 화살표로',
        '지운 값에 줄 긋고 새 값',
        '이름과 시각 아래 접히는 줄들',
        '필드마다 전후',
      ],
      use: '한 가지를 한 번 고친 내용을 필드마다 전후로 보일 때.',
      diff: {
        timeline: '일이 아니라 값이 어떻게 바뀌었나',
        'key-value-list': '지금 값이 아니라 전과 후',
      },
      props: {
        layout: ['inline', 'stacked'],
        expanded: ['true', 'false'],
        state: ['default', 'hover'],
      },
      labels: { inline: '한 줄', stacked: '위아래' },
      parts: { 머리: 'head', 누가: 'who', 때: 'time', 필드: 'field', 전: 'before', 후: 'after' },
      /* the head's author name and the fields come from data props; who and time are the caller's to fill */
      slots: { props: ['who', 'time'] },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/ok-subtle',
        'color/danger-subtle',
        'type/body',
        'type/label',
        'type/small',
        'font/mono',
        'space/1',
        'space/2',
        'space/4',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'motion/fast',
      ],
      wide: true,
      render: (p) => changeEntry(p),
      stage: () =>
        `<div class="demo-list-views-changes">${changeEntry({ expanded: 'true' }, { rows: changes.slice(1, 2) })}${changeEntry({ expanded: 'false' }, { who: '이', name: '이구조', time: '12.12 10:05', at: '2026-12-12T10:05', rows: [['축척', '1:50', '1:100', true]] })}</div>`,
    },
    {
      id: 'tree-view',
      ko: '트리 뷰',
      en: 'Tree view',
      also: ['트리', '폴더 트리', '계층 목록'],
      keywords: [
        '폴더 안에 폴더',
        '꺾쇠를 누르면 아래가 펼쳐짐',
        '들여 쓴 계층 줄',
        '탐색기 왼쪽 판',
      ],
      use: '안에 안이 있는 것을 펼쳐 가며 찾을 때.',
      diff: { accordion: '여러 층으로 들어간다', 'grouped-list': '묶음 안에 또 묶음' },
      props: { expanded: ['true', 'false'], state: ['default', 'hover', 'selected'] },
      labels: { expanded: '펼침' },
      parts: { 줄: 'row', 꺾쇠: 'chevron', 들여쓰기: 'indent', 수: 'count' },
      /* slots: none; the rows come from a data prop, nested, each with its name and count */
      slots: {},
      tokens: [
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'type/body',
        'type/small',
        'space/1',
        'space/2',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'motion/fast',
      ],
      wide: true,
      render: (p) => treeView(p),
      stage: (p) =>
        `<div class="demo-list-views-frame" data-scroll>${treeView({ ...p, expanded: 'false' })}</div>`,
    },
    {
      id: 'grouped-list',
      ko: '그룹 리스트',
      en: 'Grouped list',
      also: ['섹션 리스트', '묶음 목록', '스티키 헤더 목록'],
      keywords: [
        '오늘 어제로 나뉜 목록',
        '묶음 머리가 위에 붙어 있음',
        '내려도 제목이 남는 목록',
        '날짜별 묶음',
      ],
      /* which property each rule below is: a row that is not pressed row=plain (its button a ghost button of size s),
         a head that does not fold fold=false, the meta under the title lines=two, the note has-note, the value at
         the row's end has-value */
      use: '긴 목록을 날짜나 종류로 묶어 보일 때. 묶음마다 머리 아래에 짧은 설명을 둘 수 있다.',
      rules: [
        '줄 끝에 따로 누를 단추가 있으면 줄 자체는 누르지 않는 줄로 하고, 그 단추는 작은 아이콘 단추나 글자 단추로 둔다.',
        '접을 까닭이 없는 묶음의 머리는 접지 않는 제목으로 둔다.',
        '제목이나 곁글이 길거나 폭이 좁으면 곁글을 제목 아래 둘째 줄로 내린다.',
        '금액이나 크기처럼 줄마다 견줄 값은 곁글에 섞지 않고 줄 끝 값으로 둔다: 오른쪽 맞춤에 숫자 폭이 같다.',
        '누르지 않는 줄에 값을 두면 줄마다 같은 단추로 끝내야 값의 끝이 맞는다.',
      ],
      diff: { 'list-view': '묶음 머리로 나뉜다', 'tree-view': '한 층만 묶는다' },
      props: {
        header: ['sticky', 'plain'],
        row: ['button', 'plain'],
        fold: ['true', 'false'],
        lines: ['one', 'two'],
        'has-note': ['false', 'true'],
        'has-value': ['false', 'true'],
      },
      needs: ['basics'],
      labels: {
        header: '묶음 머리',
        sticky: '위에 붙음',
        'header.plain': '같이 흘러감',
        row: '줄',
        button: '누르는 줄',
        'row.plain': '누르지 않는 줄',
        fold: '머리로 접기',
        'fold.true': '접음',
        'fold.false': '접지 않음',
        lines: '곁글 자리',
        one: '제목 옆',
        two: '제목 아래',
        'has-note': '묶음 설명',
        'has-value': '줄 끝 값',
      },
      parts: {
        '묶음 머리': 'section-header',
        수: 'count',
        '묶음 설명': 'note',
        줄: 'row',
        '글 묶음': 'text',
        제목: 'title',
        곁글: 'meta',
        값: 'value',
        동작: 'action',
      },
      /* slots: none; the groups come from a data prop, each with its title (which may hold a tag), note, data-* and rows
         (a row's title, meta, link, action and data-*) */
      slots: {},
      tokens: [
        'color/ground-2',
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'type/body',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'size/control-s',
        'size/row',
        'radius/s',
        'motion/fast',
      ],
      wide: true,
      render: (p) => `<div class="demo-list-views-frame">${groupedList(p)}</div>`,
      /* the cell: a head that does not fold, with a tag and a note; two-line plain rows ending with a value and a text
         button */
      stage: () =>
        `<div class="demo-list-views-frame" data-scroll>${groupedList(
          {
            header: 'sticky',
            row: 'plain',
            fold: 'false',
            lines: 'two',
            'has-note': 'true',
            'has-value': 'true',
          },
          [
            [
              '평면도',
              [
                ['1층 평면도', 'A-101'],
                ['2층 평면도', 'A-102'],
              ],
            ],
          ],
          {
            heads: { 평면도: UI.tag('ok', '승인') },
            notes: { 평면도: '구조 검토를 마친 판' },
            who: ['구조팀이 3일 전 고침, 기둥 위치를 옮기고 계단 폭을 넓힘', '설계팀이 오늘 고침'],
            values: { '1층 평면도': '24.6 MB', '2층 평면도': '8.1 MB' },
            action: (t) =>
              UI.button({ variant: 'ghost', size: 's', label: '열기' }).replace(
                '<button',
                `<button aria-label="${t} 열기" data-toast="도면을 엽니다"`,
              ),
          },
        )}</div>`,
    },
    {
      id: 'checklist',
      ko: '체크리스트',
      en: 'Checklist',
      also: ['할 일 목록', '투두 리스트', '점검표'],
      keywords: ['네모에 체크하는 줄', '한 일은 줄이 그어짐', '몇 개 했나 막대', '할 일 목록'],
      use: '해야 할 일을 하나씩 지워 갈 때. 남은 일이 눈에 먼저 들어와야 하면 안 한 줄을 굵게(emphasis=remaining).',
      diff: {
        checkbox: '체크 칸이 모인 일의 목록',
        'setup-checklist': '처음 설정이 아니라 아무 일이나',
        'kanban-board': '했다 안 했다 둘뿐',
        'consent-list': '허용할 것이 아니라 할 일',
      },
      props: { progress: ['true', 'false'], emphasis: ['default', 'remaining'] },
      needs: ['form'],
      labels: {
        progress: '진행 표시',
        emphasis: '강조',
        'emphasis.default': '없음',
        remaining: '남은 일',
      },
      parts: { 머리: 'header', 진행: 'progress', 줄: 'item', '체크 칸': 'checkbox' },
      slots: { props: ['header'] },
      tokens: [
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/ok',
        'type/body',
        'type/small',
        'space/1',
        'space/2',
        'radius/pill',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => checklist(p),
    },
    {
      id: 'consent-list',
      ko: '동의 목록',
      en: 'Consent list',
      also: ['권한 동의', '권한 요청 목록', '허용 목록'],
      keywords: [
        '줄마다 체크 칸과 설명',
        '무엇을 허용할지 고르기',
        '모두 허용',
        '권한마다 왜 쓰는지',
      ],
      /* a nice-to-have row ticked beforehand is the pattern pre-checked-consent (dark patterns) */
      use: '무엇을 허용할지 하나씩 고르게 할 때. 줄마다 왜 쓰는지 한 줄로 적고, 처음엔 비워 둔다.',
      rules: [
        '그것 없이는 서비스가 돌지 않는 것만 필수 줄로 둔다: 늘 켜져 있고 끌 수 없다.',
        '있으면 좋은 정도의 허용을 미리 켜 두지 않는다.',
      ],
      diff: {
        checkbox: '체크 칸마다 이름과 까닭 한 줄',
        checklist: '한 일이 아니라 허용할 것',
        'pre-checked-consent': '미리 체크하지 않는다',
        'terms-consent': '약관이 아니라 권한, 줄마다 까닭',
        'permission-priming': '권한 여럿을 한 번에',
      },
      needs: ['form', 'indicators'],
      /* the rows come from a data prop, each with its name and why; the caller names the group and may word the
         allow-all row (allContent, since all is also a property) */
      slots: { props: ['head', 'all', 'required-mark'] },
      props: { all: ['true', 'false'], required: ['false', 'true'] },
      labels: { all: '모두 허용 줄', required: '필수 줄' },
      parts: {
        머리: 'head',
        '모두 허용': 'all',
        줄: 'item',
        '체크 칸': 'checkbox',
        이름: 'title',
        '필수 표시': 'required-mark',
        설명: 'desc',
      },
      tokens: [
        'color/ink',
        'color/ink-3',
        'color/line',
        'type/body',
        'type/label',
        'space/1',
        'size/control-s',
        'line/hair',
      ],
      wide: true,
      render: (p) => consentList(p),
      /* a piece of a screen that scrolls: the allow-all row and the first rows under it */
      stage: () =>
        `<div class="demo-list-views-frame" data-pad>${consentList({ all: 'true', required: 'true' }, consents.slice(0, 2), false)}</div>`,
    },
  ],
};

/* carousel: the arrows turn one card; the dots follow the scroll */
UI.part('carousel', (el) => {
  const track = $('.ui-carousel__track', el),
    cards = $$('.ui-carousel__card', el),
    dots = $$('.ui-carousel__dots i', el);
  const at = () => Math.round(track.scrollLeft / (cards[1]!.offsetLeft - cards[0]!.offsetLeft));
  const sync = () => {
    const i = Math.min(at(), cards.length - 1);
    dots.forEach((d, k) => d.toggleAttribute('data-on', k === i));
    $$('.ui-carousel__step', el).forEach((b) => {
      b.disabled =
        b.dataset.step === '-1'
          ? i === 0
          : track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    });
  };
  on(el, 'click', (e) => {
    const b = e.target.closest('.ui-carousel__step');
    if (b)
      track.scrollBy({
        left: Number(b.dataset.step) * (cards[1]!.offsetLeft - cards[0]!.offsetLeft),
        behavior: 'smooth',
      });
  });
  on(track, 'scroll', sync, { passive: true });
  on(track, 'keydown', (e) => {
    const k = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (k) {
      e.preventDefault();
      track.scrollBy({
        left: k * (cards[1]!.offsetLeft - cards[0]!.offsetLeft),
        behavior: 'smooth',
      });
    }
  });
  requestAnimationFrame(sync);
});

/* kanban: a press on a card opens it (here a toast says so); Shift with the left or right arrow moves it a lane, as
   does its menu; a card can also be dragged onto a lane. The moved card's control keeps the focus, and the move is
   read out. */
UI.part('kanban', (el) => {
  const lanes = $$('.ui-kanban-board__lane', el);
  const said = $(':scope > [aria-live]', el);
  const count = () =>
    lanes.forEach((l) => {
      $('.ui-kanban-board__count', l).textContent = $$('.ui-kanban-board__card', l).length as any;
    });
  const move = (card: El, lane: El) => {
    $('.ui-kanban-board__cards', lane).append(card);
    card.classList.remove('is-moved');
    void card.offsetWidth;
    card.classList.add('is-moved');
    count();
    const to = String(lanes.indexOf(lane));
    $$('[role=menuitemradio]', card).forEach((x) =>
      x.setAttribute('aria-checked', String(x.dataset.lane === to)),
    );
    const open = $('.ui-kanban-board__open', card);
    if (said)
      said.textContent = `${open.textContent}: ${lane.getAttribute('aria-label')}(으)로 옮김`;
    open.focus();
    lane.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    }); /* a narrow board's lane at the edge */
  };
  let dragged: El | null = null;
  on(el, 'click', (e) => {
    const open = e.target.closest('.ui-kanban-board__open');
    if (open) UI.toast(`${open.textContent} 열기`);
  });
  on(el, 'keydown', (e) => {
    const open = e.target.closest('.ui-kanban-board__open');
    if (!open || !e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key];
    if (!step) return;
    e.preventDefault();
    const card = open.closest('.ui-kanban-board__card');
    const to = lanes[lanes.indexOf(card.closest('.ui-kanban-board__lane')) + step];
    if (to) move(card, to);
  });
  /* mi-pick does not bubble: it is heard on each card's menu */
  $$('[data-ui~="mi-pop"]', el).forEach((m) =>
    on(m, 'mi-pick', (e) => {
      const to = lanes[Number(e.detail.item.dataset.lane)];
      const card = e.detail.button.closest('.ui-kanban-board__card');
      if (to && card && to !== card.closest('.ui-kanban-board__lane')) move(card, to);
    }),
  );
  on(el, 'dragstart', (e) => {
    dragged = e.target.closest('.ui-kanban-board__card');
    if (dragged) {
      dragged.dataset.state = 'dragging';
      e.dataTransfer.effectAllowed = 'move';
    }
  });
  on(el, 'dragend', () => {
    if (dragged) delete dragged.dataset.state;
    dragged = null;
    lanes.forEach((l) => delete l.dataset.over);
  });
  lanes.forEach((l) => {
    on(l, 'dragover', (e) => {
      if (dragged) {
        e.preventDefault();
        l.dataset.over = 'true';
      }
    });
    on(l, 'dragleave', () => delete l.dataset.over);
    on(l, 'drop', (e) => {
      e.preventDefault();
      delete l.dataset.over;
      if (dragged && dragged.closest('.ui-kanban-board__lane') !== l) move(dragged, l);
    });
  });
});

/* tree view: a press on a row with rows under it opens or closes them; a press on a leaf picks it.
   Arrow keys: right opens, left closes, up and down move between visible rows. */
UI.part('tree-view', (el) => {
  // the rows shown: none under a closed branch's hidden group
  const rows = () => $$('.ui-tree-view__row', el).filter((r) => !r.closest('[hidden]'));
  /* the row last reached is the tree's one Tab stop */
  const stop = (r: El) =>
    $$('.ui-tree-view__row', el).forEach((x) => x.setAttribute('tabindex', x === r ? '0' : '-1'));
  on(el, 'focusin', (e) => {
    const r = e.target.closest('.ui-tree-view__row');
    if (r) stop(r);
  });
  on(el, 'click', (e) => {
    const r = e.target.closest('.ui-tree-view__row');
    if (!r) return;
    // the row pressed is the Tab stop, also where a click does not focus (Safari); a closed branch keeps it too
    stop(r);
    if (r.hasAttribute('data-leaf')) {
      $$('.ui-tree-view__row', el).forEach((x) => x.removeAttribute('aria-current'));
      r.setAttribute('aria-current', 'true');
      return;
    }
    const open = r.getAttribute('aria-expanded') !== 'true';
    r.setAttribute('aria-expanded', String(open));
    r.nextElementSibling.hidden = !open;
  });
  on(el, 'keydown', (e) => {
    const r = e.target.closest('.ui-tree-view__row');
    const move =
      r &&
      !e.defaultPrevented &&
      treeMove(e, r, rows(), (x) => $('.ui-tree-view__name', x)?.textContent ?? '');
    if (!move) return;
    e.preventDefault();
    if (move.toggle) r.click();
    else move.to?.focus();
  });
});

/* grouped list: the heading closes and opens its group (a head that does not fold is not a button) */
UI.part('grouped-list', (el) =>
  on(el, 'click', (e) => {
    const h = e.target.closest('button.ui-grouped-list__head');
    if (!h) return;
    const open = h.getAttribute('aria-expanded') !== 'true';
    h.setAttribute('aria-expanded', String(open));
    h.closest('.ui-grouped-list__group').querySelector('.ui-grouped-list__rows').hidden = !open;
  }),
);

/* checklist: the count and the bar follow the ticks; all ticked says so with a sign */
UI.part('checklist', (el) =>
  on(el, 'change', () => {
    const boxes = $$('input[type=checkbox]', el),
      n = boxes.filter((b) => b.checked).length;
    const count = $('[data-count]', el);
    if (!count) return;
    count.textContent = `${n}/${boxes.length}`;
    $('.ui-checklist__bar > i', el).style.width = `${Math.round((n / boxes.length) * 100)}%`;
    $('.ui-checklist__count', el).hidden = n === boxes.length;
    $('.ui-checklist__done', el).hidden = n !== boxes.length;
  }),
);

/* sample: a new picture lands in whichever column is shortest; after a few the wall starts over */
UI.part('list-views-masonry', (el) => {
  let n = 0;
  const wall = $('.ui-masonry', el);
  const first = wall.innerHTML;
  on($('.demo-list-views-add', el), 'click', () => {
    if (++n > 6) {
      wall.innerHTML = first;
      n = 0;
      return;
    }
    const cols = $$('.ui-masonry__col', wall);
    const low = cols.reduce((a, c) => (c.scrollHeight < a.scrollHeight ? c : a));
    low.insertAdjacentHTML('beforeend', brick(n + 2, ' data-new'));
    low.lastElementChild!.scrollIntoView({ block: 'nearest' });
  });
});

/* sample: a new entry goes on top of the line, marked as the latest */
UI.part('list-views-timeline', (el) => {
  const said = [
    ['방금', '모형 사진 올림', '최'],
    ['방금', '평면도 고침', '김'],
    ['방금', '회의록 남김', '이'],
  ];
  let k = 0;
  on($('.ui-button', el), 'click', () => {
    const ol = $('.ui-timeline', el),
      [d, t, who] = said[k++ % said.length]!;
    $$('li', ol).forEach((li) => li.removeAttribute('data-latest'));
    ol.insertAdjacentHTML(
      'afterbegin',
      `<li data-latest data-new><span class="ui-timeline__time">${d}</span><i class="ui-timeline__dot"></i><span class="ui-timeline__text">${t}<span class="ui-timeline__who">${who}</span></span></li>`,
    );
    if ($$('li', ol).length > 6) ol.lastElementChild!.remove();
  });
});

/* consent list: a required row (aria-disabled) stays ticked whatever is pressed */
UI.part('consent-list', (el) => {
  on(el, 'click', (e) => {
    if (e.target.closest('input[aria-disabled="true"]')) e.preventDefault();
  });
});
