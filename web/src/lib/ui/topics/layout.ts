/* Topic: 화면 배치 (Layout). Registry and behaviour; the look is in layout.css.
   How a screen is divided: the grid under it, the steps of space, and the usual frames (one column,
   a side panel, two panes, a list beside its detail, tiles, header-three-columns-footer) and how a
   frame changes with the width. The work-screen frame (rail, side panel, main, aside, status bar)
   is drawn from the layout roles (--layout-*), to scale, so a theme that changes them redraws it.
   Every number written in a sample is read from the roles when it is drawn, never typed. */
import { roleHost, watchRoles } from '../role-host';
import { UI, type Topic, type El, type Props } from '../ui';
import { wireDivider } from '../divider';

const { icon, attrs, pic, $, $$, on } = UI;

/* the value of a role as a plain number ("32px" -> "32"); kept fresh by the part layout-values */
const read = (name: string) =>
  getComputedStyle(roleHost()).getPropertyValue(name).trim().replace(/px$/, '');
const val = (name: string) =>
  `<span class="ui-mono" data-val="${name}">${UI.esc(read(name))}</span>`;
const seg = (label: string, list: string[][], current: string) =>
  `<span class="ui-segmented-control" data-size="s" role="radiogroup" aria-label="${label}" data-ui="radios">${list
    .map(
      ([v, html, name]) =>
        `<button type="button" role="radio" data-value="${v}" aria-checked="${v === current}" tabindex="${v === current ? 0 : -1}"${name ? ` aria-label="${name}"` : ''}>${html}</button>`,
    )
    .join('')}</span>`;

/* ---------- layout grid ---------- */
const GRID: Record<string, { n: number; m: string; g: string; ko: string; glyph: string }> = {
  desktop: { n: 12, m: '--space-6', g: '--space-5', ko: 'PC', glyph: 'monitor' },
  tablet: { n: 8, m: '--space-5', g: '--space-4', ko: '태블릿', glyph: 'tablet' },
  phone: { n: 4, m: '--space-4', g: '--space-3', ko: '휴대폰', glyph: 'phone' },
};
const SPLITS = ['12', '6-6', '4-4-4', '8-4', '3-9'];
/* how each split lands on each width: the same proportions on fewer columns; a phone stacks */
const SPANS: Record<string, Record<string, number[]>> = {
  desktop: { 12: [12], '6-6': [6, 6], '4-4-4': [4, 4, 4], '8-4': [8, 4], '3-9': [3, 9] },
  tablet: { 12: [8], '6-6': [4, 4], '4-4-4': [4, 4, 4], '8-4': [5, 3], '3-9': [2, 6] },
  phone: { 12: [4], '6-6': [4, 4], '4-4-4': [4, 4, 4], '8-4': [4, 4], '3-9': [4, 4] },
};
const splitName = (s: string) => s.split('-').join(' + ');
const layoutGrid = (p: Props) => {
  const w = GRID[p.width]!,
    n = w.n,
    spans = SPANS[p.width]![p.split]!;
  return `<span ${attrs('layout-grid', p)} data-ui="layout-values">
      <span class="ui-layout-grid__marks" data-row="top"><span class="ui-layout-grid__mark" data-is="margin"><span>여백 ${val(w.m)}</span></span><span class="ui-layout-grid__mark" data-is="column" style="grid-column:${n}"><span>단 <span class="ui-mono">${n}</span></span></span></span>
      <span class="ui-layout-grid__frame"><span class="ui-layout-grid__cols">${'<i></i>'.repeat(n)}</span><span class="ui-layout-grid__blocks">${spans.map((s) => `<i style="grid-column:span ${s}"><span class="ui-mono">${s}</span></i>`).join('')}</span></span>
      <span class="ui-layout-grid__marks" data-row="bottom"><span class="ui-layout-grid__mark" data-is="gutter"><span>거터 ${val(w.g)}</span></span></span>
    </span>`;
};

/* ---------- split view ---------- */
/* a small screen at the catalogue's size: the widths are the specimen's, the markup is the component's */
const splitRow = (name: string, when: string) =>
  `<li class="ui-list__row"><span class="ui-list__title">${name}</span><span class="ui-list__meta">${when}</span></li>`;
const splitView = (p: Props) => {
  const moves = p.resizable === 'true' && p.narrow !== 'none';
  const list = `<ul class="ui-list" data-density="compact" data-row="plain">${splitRow('1층 평면도', '2일')}${splitRow('2층 평면도', '3일')}${splitRow('배치도', '5일')}</ul>`;
  const pane = (side: string, head: string, body: string) =>
    `<section class="ui-split-view__pane" data-side="${side}" aria-label="${head}"><header class="ui-split-view__head"><b>${head}</b></header><div class="ui-split-view__body">${body}</div></section>`;
  const narrow = p.narrow === 'end';
  return `<div ${attrs('split-view', p)} data-ui="split-view" data-static style="--_width:128px;--_least:96px;--_other:96px"><header class="ui-split-view__bar"><h3 class="ui-split-view__heading">도면</h3></header>${narrow ? pane('start', '1층 평면도', pic('plan')) : pane('start', '목록', list)}${moves ? '<span class="ui-split-view__divider" role="separator" tabindex="0" aria-orientation="vertical" aria-label="두 칸의 너비" aria-valuemin="96" aria-valuemax="200" aria-valuenow="128"></span>' : ''}${narrow ? pane('end', '목록', list) : pane('end', '1층 평면도', pic('plan'))}</div>`;
};

/* ---------- column splits ---------- */
const COLS: Record<string, string> = {
  '1-1': '1 : 1',
  '2-1': '2 : 1',
  '1-2': '1 : 2',
  '1-1-1': '1 : 1 : 1',
  '1-1-1-1': '1 : 1 : 1 : 1',
};
const blockNames = ['평면', '단면', '입면', '배치'];
const columnSplits = (p: Props) =>
  `<span ${attrs('column-splits', p)}><span class="ui-column-splits__head"><b>도면</b><span class="ui-mono">${COLS[p.split]}</span></span><span class="ui-column-splits__body">${p.split
    .split('-')
    .map(
      (_: string, i: number) =>
        `<span class="ui-column-splits__block"><b>${blockNames[i]}</b><i class="demo-lines"></i></span>`,
    )
    .join('')}</span></span>`;

/* ---------- the work-screen frame, to scale ---------- */
const workFrame = () => `<span class="demo-layout-work__rail"><i></i><i></i><i></i></span>
    <span class="demo-layout-work__side"><i class="demo-lines"></i></span>
    <span class="demo-layout-work__main">${pic('plan')}</span>
    <span class="demo-layout-work__aside"><i class="demo-lines"></i></span>`;

/* ---------- master-detail rows and their detail ---------- */
const SHEETS: [string, string, string, string][] = [
  ['배치도', 'A-001', '1:600', 'site'],
  ['1층 평면도', 'A-101', '1:200', 'plan'],
  ['종단면도', 'A-201', '1:200', 'section'],
];
const detail = (s: [string, string, string, string]) =>
  `<b>${s[0]}</b><span class="ui-mono">${s[1]} / ${s[2]}</span><span class="ui-master-detail__pic">${pic(s[3])}</span>`;

export const layout: Topic = {
  id: 'layout',
  ko: '화면 배치',
  en: 'Layout',
  group: 'screens',
  kind: 'term',
  note: '화면을 어떻게 나누고 여백을 어떻게 재는가',
  items: [
    {
      id: 'layout-grid',
      ko: '레이아웃 그리드',
      en: 'Layout grid',
      also: ['그리드', '12단 그리드', '칼럼 그리드'],
      keywords: [
        '세로 기둥 줄',
        '열두 칸 눈금',
        '내용을 맞추는 안 보이는 줄',
        '여백과 거터',
        '단 나눔 눈금',
      ],
      use: '화면 안 덩어리를 같은 눈금에 맞출 때.',
      diff: {
        'column-splits': '내용이 아니라 밑에 깐 눈금',
        'spacing-scale': '가로 위치를 맞추는 눈금',
      },
      props: { split: SPLITS, width: ['desktop', 'tablet', 'phone'] },
      labels: {
        split: '나누기',
        width: '폭',
        12: '12',
        '6-6': '6 + 6',
        '4-4-4': '4 + 4 + 4',
        '8-4': '8 + 4',
        '3-9': '3 + 9',
        desktop: 'PC 12단',
        tablet: '태블릿 8단',
        phone: '휴대폰 4단',
      },
      parts: { 틀: 'frame', 여백: 'margin', 단: 'column', 거터: 'gutter', 덩어리: 'block' },
      tokens: ['space/6', 'space/5'],
      wide: true,
      render: layoutGrid,
      stage:
        () => `<div class="demo-layout-gridbox" data-ui="layout-grid" data-split="8-4" data-width="desktop">
          <button type="button" class="demo-layout-gridbox__hit" aria-label="나누기 바꾸기">${layoutGrid({ split: '8-4', width: 'desktop' })}</button>
          <span class="demo-layout-gridbox__tools">${seg(
            '폭',
            Object.entries(GRID).map(([k, w]) => [
              k,
              `${icon(w.glyph)}<span class="ui-mono">${w.n}</span>`,
              `${w.ko} ${w.n}단`,
            ]),
            'desktop',
          )}<button type="button" class="ui-button" data-size="s" data-cycle>${icon('columns')}<span class="ui-mono">${splitName('8-4')}</span></button></span>
        </div>`,
    },
    {
      id: 'column-splits',
      ko: '단 나누기',
      en: 'Column splits',
      also: ['2단', '3단', '칼럼 나누기'],
      keywords: ['반반 나눔', '삼등분', '2대1로 나눈 화면', '내용을 몇 단으로'],
      use: '내용을 나란히 몇 단으로 놓을 때.',
      diff: { 'layout-grid': '눈금이 아니라 실제 내용 덩어리', 'bento-grid': '단의 높이가 같다' },
      props: { split: Object.keys(COLS) },
      labels: {
        split: '나누기',
        '1-1': '1 : 1',
        '2-1': '2 : 1',
        '1-2': '1 : 2',
        '1-1-1': '1 : 1 : 1',
        '1-1-1-1': '1 : 1 : 1 : 1',
      },
      parts: { 단: 'column', '단 사이': 'gap' },
      tokens: ['space/5'],
      wide: true,
      render: columnSplits,
      stage: () =>
        `<button type="button" class="demo-layout-cycle" data-ui="column-splits" aria-label="나누기 바꾸기">${columnSplits({ split: '2-1' })}</button>`,
    },
    {
      id: 'spacing-scale',
      ko: '간격 체계',
      en: 'Spacing scale',
      also: ['스페이싱', '여백 단계', '간격 토큰'],
      keywords: ['4의 배수 여백', '정해 둔 간격 단계', '여백을 재는 자', '4 8 12 16 24'],
      use: '여백을 정해 둔 몇 단계에서만 고를 때.',
      diff: { 'layout-grid': '덩어리 사이 거리를 재는 자' },
      tokens: ['space/1', 'space/2', 'space/3', 'space/4', 'space/5', 'space/6', 'space/7'],
      wide: true,
      stage: () =>
        `<div class="ui-spacing-scale" data-ui="layout-values spacing-scale"><span class="ui-spacing-scale__ruler" role="radiogroup" aria-label="간격 단계">${[
          1, 2, 3, 4, 5, 6, 7,
        ]
          .map(
            (n) =>
              `<button type="button" class="ui-spacing-scale__step" role="radio" aria-checked="${n === 3}" tabindex="${n === 3 ? 0 : -1}" data-step="${n}" aria-label="space ${n}"><span class="ui-spacing-scale__val">${val('--space-' + n)}</span><i style="width:var(--space-${n});height:var(--space-${n})"></i><span class="ui-spacing-scale__n ui-mono">${n}</span></button>`,
          )
          .join('')}</span><span class="ui-spacing-scale__say" aria-live="polite"></span></div>`,
    },
    {
      id: 'single-column',
      ko: '1단 레이아웃',
      en: 'Single column',
      also: ['원 칼럼', '가운데 정렬 본문'],
      keywords: [
        '한 줄로 내려가는 화면',
        '가운데 좁은 글 기둥',
        '블로그 글 모양',
        '양옆이 빈 본문',
      ],
      use: '글이나 한 가지 일을 위에서 아래로 읽힐 때.',
      diff: { 'sidebar-layout': '옆 기둥 없이 한 줄', 'line-length': '본문 폭을 줄 길이로 막는다' },
      tokens: [],
      wide: true,
      stage: () =>
        `<button type="button" class="demo-layout-cycle demo-layout-single" data-ui="layout-single" data-narrow="false" aria-label="화면 폭 바꾸기"><span class="demo-screen ui-single-column"><span class="ui-single-column__bar"><i></i><span class="ui-mono">넓은 화면</span></span><span class="ui-single-column__col"><b>제출 안내</b><i class="demo-lines"></i></span></span></button>`,
    },
    {
      id: 'sidebar-layout',
      ko: '사이드바 레이아웃',
      en: 'Sidebar layout',
      also: ['좌측 메뉴 레이아웃', '내비게이션 패널'],
      keywords: [
        '왼쪽에 메뉴 기둥',
        '옆 메뉴와 본문',
        '관리 화면 모양',
        '아이콘 줄과 옆 판',
        '판을 접는 단추',
      ],
      use: '늘 쓰는 메뉴를 옆에 세워 둘 때.',
      diff: {
        'split-view': '옆 판은 메뉴, 본문이 주인',
        'master-detail': '옆 판이 본문을 고르지 않는다',
      },
      parts: { '아이콘 줄': 'rail', '옆 판': 'side-panel', 본문: 'main', '상태 줄': 'status-bar' },
      tokens: ['screen/rail', 'screen/side'],
      wide: true,
      stage:
        () => `<div class="demo-screen ui-sidebar-layout" data-ui="layout-values sidebar-layout" data-side="open">
          <span class="ui-sidebar-layout__rail"><button type="button" class="ui-sidebar-layout__toggle" aria-pressed="true" aria-label="옆 판 접기">${icon('panel-left')}</button><i>${icon('layers')}</i><i>${icon('history')}</i></span>
          <span class="ui-sidebar-layout__side"><b>도면</b><i class="demo-lines"></i></span>
          <span class="ui-sidebar-layout__main">${pic('plan')}</span>
          <span class="ui-sidebar-layout__status"><span>${val('--screen-rail')}</span><span>${val('--screen-side')}</span><span>본문</span></span>
        </div>`,
    },
    {
      id: 'split-view',
      ko: '스플릿 뷰',
      en: 'Split view',
      kind: 'component',
      also: ['분할 화면', '창 나누기', '디바이더'],
      keywords: [
        '화면을 둘로 나눔',
        '가운데 막대를 끌어 넓힘',
        '좌우 두 창',
        '둘을 나란히 견줌',
        '칸마다 따로 스크롤',
      ],
      use: '넓은 화면을 두 칸으로 나누고 칸마다 따로 스크롤하게 할 때.',
      diff: {
        'master-detail': '칸의 너비, 머리와 발, 위의 한 줄까지 갖춘 틀',
        'sidebar-layout': '옆 칸이 메뉴가 아니라 내용이다',
        'app-frame': '창 전체가 아니라 본문 안을 나눈다',
      },
      props: {
        narrow: ['start', 'end', 'none'],
        resizable: ['false', 'true'],
        form: ['auto', 'pc', 'phone'],
        show: ['start', 'end'],
      },
      labels: {
        narrow: '좁은 칸',
        start: '왼쪽',
        end: '오른쪽',
        none: '없음 (같은 너비)',
        resizable: '막대로 너비 바꾸기',
        form: '모양',
        auto: '창 너비대로',
        pc: 'PC',
        phone: '휴대폰 (한 칸)',
        show: '휴대폰에서 보이는 칸',
      },
      parts: {
        '위의 한 줄': 'bar',
        '왼쪽 칸': 'start-pane',
        '나눔 막대': 'divider',
        '오른쪽 칸': 'end-pane',
        '칸의 머리': 'head',
        '칸의 발': 'foot',
      },
      slots: { props: ['heading', 'tabs', 'actions', 'start', 'end'] },
      tokens: [
        'color/ground',
        'color/ink',
        'color/line',
        'type/body',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'space/5',
        'size/control',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => splitView(p),
      stage: () => splitView({ narrow: 'start', resizable: 'true', form: 'pc', show: 'start' }),
    },
    {
      id: 'master-detail',
      ko: '마스터 디테일',
      en: 'Master-detail',
      also: ['목록과 상세', '리스트 디테일'],
      keywords: ['왼쪽 목록 오른쪽 내용', '메일 앱 모양', '고르면 옆에 열림', '줄을 누르면 상세'],
      use: '목록에서 고른 하나를 옆에서 자세히 볼 때.',
      diff: {
        'split-view': '왼쪽에서 고른 것이 오른쪽에 뜬다',
        'sidebar-layout': '옆 판이 본문을 고른다',
      },
      parts: { 목록: 'master', 상세: 'detail' },
      tokens: [],
      wide: true,
      stage: () => `<div class="demo-screen ui-master-detail" data-ui="master-detail">
          <ul class="ui-list ui-master-detail__list" data-density="compact">${SHEETS.map((s, i) => `<li><button type="button" class="ui-list__row" data-i="${i}"${i === 0 ? ' aria-current="true"' : ''}><span class="ui-list__title">${s[0]}</span></button></li>`).join('')}</ul>
          <span class="ui-master-detail__detail" aria-live="polite">${detail(SHEETS[0]!)}</span>
        </div>`,
    },
    {
      id: 'bento-grid',
      ko: '벤토 그리드',
      en: 'Bento grid',
      also: ['벤토 박스', '타일 그리드'],
      keywords: [
        '도시락 칸 모양',
        '크기 다른 네모 모음',
        '큰 칸과 작은 칸이 섞임',
        '한눈에 보는 요약 칸',
      ],
      use: '크기가 다른 요약 칸을 한 판에 모을 때.',
      diff: {
        'grid-view': '칸의 크기가 서로 다르다',
        masonry: '줄과 단이 딱 맞는다',
        'bento-style': '배치 방법이지 겉모양이 아니다',
      },
      parts: { '큰 칸': 'feature-tile', '작은 칸': 'tile' },
      tokens: [],
      wide: true,
      stage: () => `<div class="ui-bento-grid" data-ui="bento-grid">
          <button type="button" class="ui-bento-grid__tile" data-area="a" aria-pressed="true">${pic('site')}<b>배치</b></button>
          <button type="button" class="ui-bento-grid__tile" data-area="b" aria-pressed="false"><span class="ui-mono">48</span><b>도면</b></button>
          <button type="button" class="ui-bento-grid__tile" data-area="c" aria-pressed="false"><span class="ui-mono">3</span><b>회의</b></button>
          <button type="button" class="ui-bento-grid__tile" data-area="d" aria-pressed="false">${pic('section')}<b>단면</b></button>
        </div>`,
    },
    {
      id: 'holy-grail-layout',
      ko: '성배 레이아웃',
      en: 'Holy grail layout',
      also: ['3단 레이아웃', '헤더 푸터 3단'],
      keywords: [
        '머리와 꼬리 사이 세 기둥',
        '위아래 띠와 양옆 기둥',
        '옛 포털 모양',
        '꼬리가 늘 맨 아래',
      ],
      use: '머리, 꼬리와 세 기둥을 한 화면에 둘 때.',
      diff: { 'sidebar-layout': '양옆 기둥과 머리, 꼬리가 다 있다' },
      parts: {
        머리: 'header',
        '왼쪽 기둥': 'nav',
        본문: 'main',
        '오른쪽 기둥': 'aside',
        꼬리: 'footer',
      },
      tokens: [],
      wide: true,
      stage:
        () => `<div class="demo-screen ui-holy-grail-layout" data-ui="holy-grail" data-long="false">
          <span class="ui-holy-grail-layout__head">머리</span>
          <span class="ui-holy-grail-layout__nav">메뉴</span>
          <span class="ui-holy-grail-layout__main"><i class="demo-lines"></i><button type="button" class="ui-button" data-size="s">${icon('plus')}글 늘리기</button></span>
          <span class="ui-holy-grail-layout__aside">곁</span>
          <span class="ui-holy-grail-layout__foot">꼬리</span>
        </div>`,
    },
    {
      id: 'breakpoints',
      ko: '브레이크포인트',
      en: 'Breakpoints',
      also: ['중단점', '반응형 경계'],
      keywords: [
        '폭에 따라 바뀌는 지점',
        '휴대폰 태블릿 PC 경계',
        '좁아지면 한 줄로',
        '창을 줄이면 판이 접힘',
      ],
      use: '화면 폭마다 배치가 바뀌는 경계를 정할 때.',
      diff: { 'layout-grid': '폭이 바뀌면 배치 자체가 바뀐다' },
      parts: { 경계: 'breakpoint', 틀: 'frame' },
      tokens: [],
      wide: true,
      stage: () => `<div class="ui-breakpoints" data-ui="breakpoints" data-width="desktop">
          ${seg(
            '화면 폭',
            [
              ['phone', `${icon('phone')}<span class="ui-mono">~899</span>`, '휴대폰, 900 미만'],
              ['tablet', `${icon('tablet')}<span class="ui-mono">900</span>`, '태블릿, 900부터'],
              ['desktop', `${icon('monitor')}<span class="ui-mono">1280</span>`, 'PC, 1280부터'],
            ],
            'desktop',
          )}
          <button type="button" class="ui-breakpoints__frame" aria-label="폭 바꾸기"><span class="ui-breakpoints__in"><span class="ui-breakpoints__tabs"><i></i><i></i><i></i></span>${workFrame()}</span></button>
        </div>`,
    },
  ],
};

/* layout-values: every [data-val] number follows its role when a theme or the editor changes it */
UI.part('layout-values', (el) => {
  const fresh = () =>
    $$('[data-val]', el).forEach((x) => {
      const v = read(x.dataset.val!);
      if (x.textContent !== v) x.textContent = v;
    });
  watchRoles(fresh);
  fresh();
});

/* layout-grid (sample): a press on the drawing steps through the splits; the segments set the width */
UI.part('layout-grid', (el) => {
  const hit = $('.demo-layout-gridbox__hit', el),
    cyc = $('[data-cycle]', el);
  const draw = () => {
    hit.innerHTML = layoutGrid({ split: el.dataset.split, width: el.dataset.width });
    UI.init(hit);
    $('.ui-mono', cyc).textContent = splitName(el.dataset.split!);
  };
  const next = () => {
    el.dataset.split = SPLITS[(SPLITS.indexOf(el.dataset.split!) + 1) % SPLITS.length];
    draw();
  };
  on(hit, 'click', next);
  on(cyc, 'click', next);
  on(el, 'ui-pick', (e) => {
    el.dataset.width = e.detail.dataset.value;
    draw();
  });
});

/* column-splits (sample): a press steps through the usual ratios */
UI.part('column-splits', (el) =>
  on(el, 'click', () => {
    const keys = Object.keys(COLS),
      now = $('.ui-column-splits', el).dataset.split!;
    el.innerHTML = columnSplits({ split: keys[(keys.indexOf(now) + 1) % keys.length] });
  }),
);

/* spacing-scale: picking a step names its role, its value and what it is for */
UI.part('spacing-scale', (el) => {
  const say = $('.ui-spacing-scale__say', el),
    steps = $$('[role=radio]', el);
  const meaning = (n: string) => {
    const t = UI.tokenGroups.flatMap((g) => g.items).find((x) => x.path === 'space/' + n);
    return t ? t.ko : '';
  };
  const pick = (b: El, focus?: boolean) => {
    steps.forEach((x) => {
      const s = x === b;
      x.setAttribute('aria-checked', String(s));
      x.tabIndex = s ? 0 : -1;
    });
    const n = b.dataset.step!;
    say.innerHTML = `<span class="ui-mono">space/${n}</span><span class="ui-mono">${UI.esc(read('--space-' + n))}</span><span>${meaning(n)}</span>`;
    if (focus) b.focus();
  };
  steps.forEach((b) => on(b, 'click', () => pick(b)));
  on(el, 'keydown', (e) => {
    const i = steps.indexOf(document.activeElement as El),
      k = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (i < 0 || !k) return;
    e.preventDefault();
    pick(steps[(i + k + steps.length) % steps.length]!, true);
  });
  watchRoles(() => pick($('[aria-checked=true]', el)));
  pick($('[aria-checked=true]', el));
});

/* single column: the screen narrows and widens; the column keeps its width and the sides give way */
UI.part('layout-single', (el) =>
  on(el, 'click', () => {
    const narrow = el.dataset.narrow !== 'true';
    el.dataset.narrow = String(narrow);
    $('.ui-single-column__bar .ui-mono', el).textContent = narrow ? '좁은 화면' : '넓은 화면';
  }),
);

/* sidebar layout: the rail button folds the side panel away and back */
UI.part('sidebar-layout', (el) => {
  const b = $('.ui-sidebar-layout__toggle', el);
  on(b, 'click', () => {
    const open = el.dataset.side !== 'open';
    el.dataset.side = open ? 'open' : 'closed';
    b.setAttribute('aria-pressed', String(open));
    b.setAttribute('aria-label', open ? '옆 판 접기' : '옆 판 펴기');
  });
});

/* the split view has a divider, and so do the side columns of the catalogue (src/lib/catalog/catalog.ts) */
UI.divider = (d, opt) => void wireDivider(d, opt);

/* split view: the divider gives the narrow pane its width, 16px a step; the tabs of the bar are top-tabs' own part */
UI.part('split-view', (el) => {
  const d = $('.ui-split-view__divider', el);
  if (!d) return;
  const end = el.dataset.narrow === 'end',
    way = end ? -1 : 1,
    least = +d.getAttribute('aria-valuemin')!,
    most = +d.getAttribute('aria-valuemax')!,
    own = +d.getAttribute('aria-valuenow')!;
  const set = (v: number) => {
    v = Math.round(Math.max(least, Math.min(most, v)));
    el.style.setProperty('--_width', v + 'px');
    d.setAttribute('aria-valuenow', String(v));
  };
  UI.divider(d, {
    now: () =>
      $(`:scope > [data-side="${end ? 'end' : 'start'}"]`, el).getBoundingClientRect().width,
    set,
    perPixel: () => way,
    step: 16 * way,
    home: () => set(own),
    end: () => set(most),
  });
});

/* master-detail: the chosen row fills the detail beside it */
UI.part('master-detail', (el) =>
  on(el, 'click', (e) => {
    const r = e.target.closest('.ui-list__row');
    if (!r) return;
    $$('.ui-list__row', el).forEach((x) =>
      x === r ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current'),
    );
    $('.ui-master-detail__detail', el).innerHTML = detail(SHEETS[+r.dataset.i]!);
  }),
);

/* bento grid: the pressed tile takes the big place and the big one takes its place */
UI.part('bento-grid', (el) =>
  on(el, 'click', (e) => {
    const t = e.target.closest('.ui-bento-grid__tile');
    if (!t || t.dataset.area === 'a') return;
    const big = $('[data-area="a"]', el);
    big.dataset.area = t.dataset.area;
    t.dataset.area = 'a';
    $$('.ui-bento-grid__tile', el).forEach((x) => x.setAttribute('aria-pressed', String(x === t)));
  }),
);

/* holy grail: lengthen the main column; the side columns grow with it and the footer stays last */
UI.part('holy-grail', (el) => {
  const b = $('.ui-button', el);
  on(b, 'click', () => {
    const long = el.dataset.long !== 'true';
    el.dataset.long = String(long);
    b.innerHTML = long ? `${icon('minus')}글 줄이기` : `${icon('plus')}글 늘리기`;
    el.scrollTop = long ? el.scrollHeight : 0;
  });
});

/* breakpoints: the frame takes three widths; past each breakpoint its layout changes */
UI.part('breakpoints', (el) => {
  const order = ['phone', 'tablet', 'desktop'];
  const set = (w: string) => {
    el.dataset.width = w;
    $$('[role=radio]', el).forEach((x) => {
      const s = x.dataset.value === w;
      x.setAttribute('aria-checked', String(s));
      x.tabIndex = s ? 0 : -1;
    });
  };
  on(el, 'ui-pick', (e) => set(e.detail.dataset.value));
  on($('.ui-breakpoints__frame', el), 'click', () =>
    set(order[(order.indexOf(el.dataset.width!) + 1) % 3]!),
  );
});
