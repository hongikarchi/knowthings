/* Topic: 코드 보기 (Code). Registry and behaviour; the look is in code.css.
   How text that is code is shown: a change, file by file and line by line, before it is kept. The diff is drawn
   the way the office's desktop tool shows a change: a head per file, line numbers in mono, a removed line on the
   danger ground with a minus and an added one on the ok ground with a plus, so the sign says it without the colour.
   A head names the file (its folders give way before its name) and counts the lines added and removed, so a folded file
   still says how much changed. A changed line also says so in words, for a screen reader.
   The sample works when pressed: a file's head folds and opens its lines.

   git-graph: a repository's history for a screen, newest first (children above their parents), one row per commit.
   The lanes are worked out from the parents, the way git draws them (../git-lanes.ts): a branch keeps its column until
   it is merged or ends. Its marks are the lane graph's (src/lib/layout/lane-graph.ts), turned to run down: a lane line
   in the category colour of its column, a filled node, the checked-out commit ringed, a branch leaving or joining
   through two rounded bends (../paths.ts). A branch's colour stands with its name where the history gives one (refs),
   as a tag on the branch's tip. Its sample commits are made up: no repository, project or person.

   Each row is a real button with its own slice of the graph as an inline SVG, so the markup is whole without measuring
   (catalog.json and Figma take it as it is) and the rows scroll with their lines. One row is in the tab order at a time;
   the arrow keys, Home, End, Page Up and Page Down move along the rows, Enter or Space or a press selects one
   (aria-current), and the list sends "ui-pick" with the row (its data-commit is the commit's id).

   UI.gitGraph(commits, { label, selected, state }) -> html, for a project's own history:
     commits  [{ id, parents: [id, ...], message, date, refs?: [name, ...], head?: true }], in topological order
              (git log --topo-order or --date-order: every child above its parents); a parent that
              is not in the list (the history goes on) runs its line to the bottom edge */
import { UI, type Topic, type El, type Props } from '../ui';
import { layout, rowMarks, spoken, cat, type Commit, type RowMarks } from '../git-lanes';

const { icon, attrs, esc, $$, on } = UI;

/** One line of a change: added, removed, kept, or a run of kept lines left out (its text says how many). */
type Line = { kind: 'add' | 'del' | 'same' | 'gap'; old?: number; new?: number; text: string };
type File = { path: string; uncommitted?: boolean; lines: Line[] };

const change: File[] = [
  {
    path: 'tokens/color.json',
    uncommitted: true,
    lines: [
      { kind: 'same', old: 11, new: 11, text: '  "ink": "#1f1e1c",' },
      { kind: 'del', old: 12, text: '  "line": "#e4e2dd",' },
      { kind: 'add', new: 12, text: '  "line": "#dcd9d3",' },
      { kind: 'same', old: 13, new: 13, text: '  "ground": "#faf9f7"' },
    ],
  },
  {
    path: 'ui/button.css',
    lines: [
      { kind: 'gap', text: '39줄 같음' },
      { kind: 'same', old: 40, new: 40, text: '.ui-button {' },
      { kind: 'del', old: 41, text: '  border-radius: 6px;' },
      { kind: 'add', new: 41, text: '  border-radius: var(--radius-s);' },
      { kind: 'add', new: 42, text: '  gap: var(--space-1);' },
      { kind: 'same', old: 42, new: 43, text: '}' },
    ],
  },
];

const signs: Record<string, string> = { add: '+', del: '-', same: '', gap: '' };
const n = (v?: number) => `<span class="ui-diff-view__no">${v ?? ''}</span>`;
/* what a screen reader hears before a changed line */
const spokenKind: Record<string, string> = { add: '더한 줄', del: '지운 줄' };
const sign = (k: string) =>
  `<span class="ui-diff-view__sign"><span aria-hidden="true">${signs[k]}</span>${spokenKind[k] ? `<span class="ui-vh">${spokenKind[k]}</span>` : ''}</span>`;
const text = (t: string) => `<span class="ui-diff-view__text">${esc(t)}</span>`;
const gap = (l: Line) => `<div class="ui-diff-view__row" data-kind="gap">${text(l.text)}</div>`;

/* unified: one column of lines, the old and the new number side by side */
const unified = (lines: Line[]) =>
  lines
    .map((l) =>
      l.kind === 'gap'
        ? gap(l)
        : `<div class="ui-diff-view__row" data-kind="${l.kind}">${n(l.old)}${n(l.new)}${sign(l.kind)}${text(l.text)}</div>`,
    )
    .join('');

/* split: the old file on the left and the new on the right. A run of removed lines faces the run of added lines
   that follows it; a kept line faces itself. The React component (src/components/diff-view) pairs them the same way. */
const splitRows = (lines: Line[]): ([Line | null, Line | null] | Line)[] => {
  const rows: ([Line | null, Line | null] | Line)[] = [];
  for (let i = 0; i < lines.length;) {
    const l = lines[i]!;
    if (l.kind === 'gap') {
      rows.push(l);
      i++;
    } else if (l.kind === 'same') {
      rows.push([l, l]);
      i++;
    } else {
      const del: Line[] = [],
        add: Line[] = [];
      while (lines[i]?.kind === 'del') del.push(lines[i++]!);
      while (lines[i]?.kind === 'add') add.push(lines[i++]!);
      for (let k = 0; k < Math.max(del.length, add.length); k++)
        rows.push([del[k] ?? null, add[k] ?? null]);
    }
  }
  return rows;
};
const half = (l: Line | null, side: 'old' | 'new') =>
  l
    ? `<span class="ui-diff-view__half" data-kind="${l.kind}">${n(l[side])}${sign(l.kind)}${text(l.text)}</span>`
    : `<span class="ui-diff-view__half" data-kind="none"></span>`;
const split = (lines: Line[]) =>
  splitRows(lines)
    .map((r) =>
      Array.isArray(r)
        ? `<div class="ui-diff-view__row">${half(r[0], 'old')}${half(r[1], 'new')}</div>`
        : gap(r),
    )
    .join('');

/* the path in two parts: the folders, cut when the head is narrow, and the file name */
const path = (p: string) => {
  const at = p.lastIndexOf('/') + 1;
  return `<span class="ui-diff-view__path">${at ? `<span class="ui-diff-view__folder">${esc(p.slice(0, at))}</span>` : ''}<span class="ui-diff-view__name">${esc(p.slice(at))}</span></span>`;
};
const count = (lines: Line[]) => {
  const of = (k: string) => lines.filter((l) => l.kind === k).length;
  return `<span class="ui-diff-view__count"><span data-kind="add">+${of('add')}</span> <span data-kind="del">−${of('del')}</span></span>`;
};

const diffView = (p: Props, files = change) =>
  `<div ${attrs('diff-view', p)}>${files
    .map((f) => {
      const open = p.state !== 'collapsed';
      return `<section class="ui-diff-view__file"><button type="button" class="ui-diff-view__head" aria-expanded="${open}">${icon('chevron-right')}${path(f.path)}${count(f.lines)}${f.uncommitted ? UI.tag('warn', '커밋 안 됨') : ''}</button><div class="ui-diff-view__lines"${open ? '' : ' hidden'}>${p.layout === 'split' ? split(f.lines) : unified(f.lines)}</div></section>`;
    })
    .join('')}</div>`;

/* ---------- git graph ---------- */

/* one row's slice of the graph, as markup */
const slice = (mk: RowMarks) =>
  `<svg class="ui-git-graph__graph" viewBox="${mk.viewBox}" aria-hidden="true" focusable="false">${mk.lines.map((l) => `<path class="ui-git-graph__line" data-cat="${l.cat}" d="${l.d}"></path>`).join('')}${mk.ring ? `<path class="ui-git-graph__ring" data-cat="${mk.ring.cat}" d="${mk.ring.d}"></path>` : ''}<path class="ui-git-graph__node" data-cat="${mk.node.cat}" d="${mk.node.d}"></path></svg>`;

const gitGraph = (commits: Commit[], p: Props = {}) => {
  const { label = '커밋 기록', selected = null, ...v } = { state: 'default', ...p };
  const m = layout(commits),
    forced = v.state !== 'default' ? 1 : -1; /* a forced state shows on the second row */
  const first = Math.max(
    0,
    commits.findIndex((c) => c.id === selected),
  );
  const rows = commits
    .map((c, r) => {
      const k = cat(m.col[r]!),
        refs = (c.refs || [])
          .map(
            (n) =>
              `<span class="ui-tag ui-git-graph__ref" data-tone="neutral" data-cat="${k}"><i class="ui-git-graph__dot" aria-hidden="true"></i>${esc(n)}</span>`,
          )
          .join('');
      return `<li><button type="button" class="ui-git-graph__row" data-commit="${esc(c.id)}"${r === forced ? ` data-state="${v.state}"` : ''}${c.id === selected ? ' aria-current="true"' : ''} tabindex="${r === first ? 0 : -1}" aria-label="${esc(spoken(c))}">${slice(rowMarks(m, commits, r))}<span class="ui-git-graph__message">${refs}<span class="ui-git-graph__text">${esc(c.message)}</span></span><span class="ui-git-graph__id">${esc(c.id.slice(0, 7))}</span><span class="ui-git-graph__date">${esc(c.date)}</span></button></li>`;
    })
    .join('');
  return `<ol ${attrs('git-graph', v)} style="--_lanes:${m.lanes}" aria-label="${esc(label)}" data-ui="git-graph">${rows}</ol>`;
};
UI.gitGraph = gitGraph;

/* ---------- sample histories: made-up ids and dates, plain Korean messages ---------- */

const hex = (n: number) => ((n * 2654435761) >>> 0).toString(16).padStart(8, '0').slice(0, 7);
const day = (n: number) => {
  const d = new Date(Date.UTC(2026, 11, 14 - n));
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
};

/* short: main with two branches off one commit, one merged back, the merge checked out */
const short: Commit[] = [
  {
    id: hex(7),
    parents: [hex(5), hex(6)],
    message: '단면도 갈래 합치기',
    date: day(0),
    refs: ['main'],
    head: true,
  },
  { id: hex(6), parents: [hex(4)], message: '단면도 번호 매김', date: day(1), refs: ['feature-a'] },
  { id: hex(5), parents: [hex(2)], message: '표지 글자 크기 고침', date: day(1) },
  { id: hex(4), parents: [hex(2)], message: '단면도 추가', date: day(2) },
  { id: hex(3), parents: [hex(2)], message: '범례 초안', date: day(3), refs: ['feature-b'] },
  { id: hex(2), parents: [hex(1)], message: '평면도 치수 고침', date: day(4) },
  { id: hex(1), parents: [], message: '처음 올림', date: day(5) },
];

/* long: a branch off main and back, again and again; one branch at a time stays open beside it */
const words = [
  '평면도 치수 고침',
  '단면도 추가',
  '범례 순서 바꿈',
  '표지 글자 크기 고침',
  '배치도 방위 고침',
  '목차 쪽 번호 맞춤',
  '입면도 재료 표시',
  '사진 설명 다듬음',
  '도면 목록 정리',
];
const long = (() => {
  const made: Commit[] = [{ id: hex(100), parents: [], message: '처음 올림', date: day(40) }];
  let main = hex(100),
    n = 101;
  for (let k = 0; k < 9; k++) {
    const name = `feature-${String.fromCharCode(97 + k)}`,
      t = 39 - k * 4,
      a = hex(n++),
      b = hex(n++),
      c = hex(n++),
      merge = hex(n++);
    made.push({ id: a, parents: [main], message: words[k]!, date: day(t) });
    made.push({ id: b, parents: [main], message: words[(k + 4) % 9]!, date: day(t - 1) });
    made.push({
      id: c,
      parents: [a],
      message: words[(k + 2) % 9]!,
      date: day(t - 2),
      refs: [name],
    });
    made.push({ id: merge, parents: [b, c], message: `${name} 합치기`, date: day(t - 3) });
    main = merge;
  }
  made[made.length - 1]!.refs = ['main'];
  made[made.length - 1]!.head = true;
  return made.reverse();
})();

export const code: Topic = {
  id: 'code',
  ko: '코드 보기',
  en: 'Code',
  group: 'parts',
  note: '코드로 된 글을 보이는 것',
  items: [
    {
      id: 'diff-view',
      ko: '바뀐 내용',
      en: 'Diff view',
      also: ['디프', '변경 사항', '비교 보기'],
      keywords: ['빨간 줄 초록 줄', '지운 줄과 더한 줄', '파일별 바뀐 곳', '줄 번호와 더하기 빼기'],
      use: '파일에 저장하기 전에 무엇이 바뀌는지 줄마다 보일 때.',
      diff: {
        'list-view': '파일 안의 줄까지 보인다',
        timeline: '언제가 아니라 무엇이 바뀌었나',
        accordion: '파일 머리로 접지만 안은 바뀐 줄',
      },
      props: { layout: ['unified', 'split'], state: ['default', 'collapsed'] },
      labels: {
        layout: '보기',
        unified: '한 줄로',
        split: '나란히',
        collapsed: '접힘',
      },
      parts: {
        파일: 'file',
        '파일 머리': 'file-header',
        경로: 'path',
        폴더: 'folder',
        '파일 이름': 'name',
        '바뀐 줄 수': 'count',
        '커밋 안 됨': 'uncommitted',
        줄: 'line',
        '줄 번호': 'line-number',
        표시: 'sign',
        '생략된 줄': 'gap',
      },
      /* the files and their lines come from a data prop */
      slots: {},
      tokens: [
        'color/surface',
        'color/ground-2',
        'color/recessed',
        'color/hover',
        'color/press',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'color/ok',
        'color/danger',
        'color/ok-subtle',
        'color/danger-subtle',
        'type/label',
        'type/small',
        'font/sans',
        'font/mono',
        'space/1',
        'space/2',
        'space/3',
        'size/row',
        'size/hit-touch',
        'radius/m',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => diffView(p),
      stage: (p) => `<div class="demo-code-frame" data-ui="diff-view">${diffView(p)}</div>`,
    },
    {
      id: 'git-graph',
      ko: '깃 그래프',
      en: 'Git graph',
      also: ['커밋 그래프', '브랜치 그래프', '커밋 기록'],
      keywords: [
        '세로로 이어진 색 선과 점',
        '갈라졌다 다시 합쳐지는 선',
        '줄마다 커밋 메시지와 날짜',
        '가지 이름표',
        '저장소 기록',
      ],
      use: '저장소의 커밋을 최신부터 보이고, 가지와 합치기를 선으로 이어 하나를 고르게 할 때.',
      diff: {
        timeline: '가지와 합치기를 선으로 잇고 줄을 고른다',
        'lane-graph': '화면용. 날짜 축 대신 커밋 한 줄씩, 고를 수 있다',
      },
      props: { state: ['default', 'hover', 'focus', 'selected'] },
      parts: {
        줄: 'row',
        그래프: 'graph',
        선: 'line',
        점: 'node',
        고리: 'ring',
        가지이름: 'ref',
        메시지: 'message',
        커밋번호: 'id',
        날짜: 'date',
      },
      /* the commits come from a data prop */
      slots: {},
      tokens: [
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/category-1',
        'color/category-2',
        'color/category-3',
        'color/category-4',
        'color/category-5',
        'color/category-6',
        'color/category-7',
        'color/category-8',
        'color/category-9',
        'color/category-10',
        'color/category-11',
        'color/category-12',
        'type/label',
        'type/small',
        'font/mono',
        'space/2',
        'radius/s',
        'radius/pill',
        'line/strong',
        'motion/fast',
      ],
      wide: true,
      render: (p) => gitGraph(short, p),
      stage: (p) =>
        `<div class="demo-code-frame">${gitGraph(long, { ...p, selected: long[2]!.id })}</div>`,
    },
  ],
};

/* diff view: a file's head folds and opens its lines */
UI.part('diff-view', (el) =>
  on(el, 'click', (e) => {
    const h = e.target.closest('.ui-diff-view__head');
    if (!h) return;
    const open = h.getAttribute('aria-expanded') !== 'true';
    h.setAttribute('aria-expanded', String(open));
    h.nextElementSibling.hidden = !open;
  }),
);

/* git graph: one row in the tab order; arrows, Home, End and the page keys move, a press selects */
UI.part('git-graph', (el: El) => {
  const rows = () => $$<El>('.ui-git-graph__row', el);
  const go = (r: El) => {
    rows().forEach((x) => (x.tabIndex = x === r ? 0 : -1));
    r.focus();
  };
  on(el, 'click', (e) => {
    const r = e.target.closest('.ui-git-graph__row');
    if (!r) return;
    rows().forEach((x) => x.removeAttribute('aria-current'));
    r.setAttribute('aria-current', 'true');
    go(r);
    el.dispatchEvent(new CustomEvent('ui-pick', { bubbles: true, detail: r }));
  });
  on(el, 'keydown', (e) => {
    const r = e.target.closest('.ui-git-graph__row');
    if (!r) return;
    const list = rows(),
      i = list.indexOf(r),
      page = Math.max(1, Math.floor(el.clientHeight / r.offsetHeight) - 1);
    const to = (
      {
        ArrowDown: i + 1,
        ArrowUp: i - 1,
        Home: 0,
        End: list.length - 1,
        PageDown: i + page,
        PageUp: i - page,
      } as Record<string, number>
    )[e.key];
    if (to == null) return;
    e.preventDefault();
    go(list[Math.max(0, Math.min(list.length - 1, to))]!);
  });
});
