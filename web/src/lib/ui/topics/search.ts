/* Topic: 검색 (Search). Registry and behaviour; the look is in search.css.
   Every sample searches the same six drawings, so the parts can be compared.
   Parts named search-… belong to a sample only. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, esc, $, $$, on } = UI;

const sheets = [
  { name: '배치도', code: 'A-001', kind: '배치', day: '12. 03.' },
  { name: '1층 평면도', code: 'A-101', kind: '평면', day: '12. 09.' },
  { name: '2층 평면도', code: 'A-102', kind: '평면', day: '12. 08.' },
  { name: '단면도', code: 'A-201', kind: '단면', day: '12. 10.' },
  { name: '입면도', code: 'A-301', kind: '입면', day: '12. 05.' },
  { name: '상세도', code: 'A-401', kind: '상세', day: '12. 01.' },
];
const places: Record<string, string[]> = {
  도면: sheets.map((s) => s.name),
  사진: ['모형 정면', '모형 평면', '현장 전경', '현장 북측', '재료 견본'],
  문서: ['설명서', '면적표'],
};
const scopes = ['전체', '도면', '사진', '문서'];
const recents = ['단면도', '1층 평면', 'A-301'];
const suggested: [string, string][] = [
  ['평면도', 'up'],
  ['단면', 'same'],
  ['1층', 'new'],
  ['상세', 'up'],
  ['입면', 'same'],
];
const sorts: [string, string][] = [
  ['recent', '최신순'],
  ['name', '이름순'],
  ['code', '번호순'],
];
const lines = ['1층 평면도를 고쳤습니다', '지붕 평면을 새로 올렸습니다', '단면과 평면 치수를 맞춤'];
const commands = [
  {
    group: '도면',
    label: '새 도면 만들기',
    glyph: 'plus',
    keys: 'Ctrl N',
    said: '새 도면을 만듭니다',
  },
  {
    group: '도면',
    label: '도면 내보내기',
    glyph: 'download',
    keys: 'Ctrl E',
    said: 'PDF로 내보냅니다',
  },
  { group: '도면', label: '도면 공유하기', glyph: 'share', keys: '', said: '공유 창을 엽니다' },
  { group: '이동', label: '설정 열기', glyph: 'settings', keys: 'Ctrl ,', said: '설정을 엽니다' },
  { group: '이동', label: '휴지통 보기', glyph: 'trash', keys: '', said: '휴지통을 엽니다' },
];

const has = (text: string, q: string) => text.toLowerCase().includes(q.trim().toLowerCase());
const find = (q: string) => sheets.filter((s) => has(s.name + ' ' + s.code, q));
const fire = (el: El, name: string, detail: any) =>
  el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
const typed = (input: El) => input.dispatchEvent(new Event('input', { bubbles: true }));

/* the text with every place the query matches wrapped in the match highlight */
const hit = (text: string, q: string, type = 'mark') => {
  q = q.trim().toLowerCase();
  if (!q) return esc(text);
  const low = text.toLowerCase();
  let out = '',
    at = 0,
    i;
  while ((i = low.indexOf(q, at)) >= 0) {
    out +=
      esc(text.slice(at, i)) +
      `<mark class="ui-match-highlight" data-type="${type}">${esc(text.slice(i, i + q.length))}</mark>`;
    at = i + q.length;
  }
  return out + esc(text.slice(at));
};

/* the search bar; every other part of this topic is built on it */
const bar = (o: Props = {}) => {
  const {
    state = 'default',
    shape = 'box',
    value = '',
    placeholder = '도면 찾기',
    label = placeholder,
    type = 'search',
    more = '',
    landmark = false,
  } = o;
  return `<div ${attrs('search-bar', { state, shape })} data-ui="search-bar"${landmark ? ' role="search"' : ''}>${icon('search')}<input class="ui-input" type="${type}" placeholder="${esc(placeholder)}" aria-label="${esc(label)}" value="${esc(value)}" autocomplete="off" spellcheck="false"${state === 'disabled' ? ' disabled' : ''}${more ? ' ' + more : ''}><output class="ui-search-bar__count"></output><button type="button" class="ui-search-bar__clear" aria-label="지우기"${value && state !== 'disabled' ? '' : ' hidden'}>${icon('close', 's')}</button></div>`;
};
const rows = (list: Props[], key = 'code') =>
  list
    .map(
      (s) =>
        `<li><span>${esc(s.name)}</span><i${key === 'code' ? ' class="ui-mono"' : ''}>${s[key]}</i></li>`,
    )
    .join('');

const options = (q: string, id: string) => {
  const list = q.trim() ? find(q) : sheets;
  return list.length
    ? list
        .map(
          (s, i) =>
            `<li class="ui-opt" role="option" id="${id}-${i}" aria-selected="false" data-value="${esc(s.name)}"><span>${hit(s.name, q, 'bold')}</span><span class="ui-autocomplete__meta">${s.code}</span></li>`,
        )
        .join('')
    : `<li class="ui-opt" role="option" aria-disabled="true">맞는 도면이 없습니다</li>`;
};
const autocomplete = (p: Props, o: Props = {}) => {
  const id = UI.uid('ac'),
    open = p.expanded === 'true';
  const value = o.value !== undefined ? o.value : p.state === 'empty' ? '창호' : open ? '면' : '';
  return `<div ${attrs('autocomplete', p)} data-ui="autocomplete">${bar({ value, type: 'text', placeholder: '도면 이름', more: `role="combobox" aria-expanded="${open}" aria-controls="${id}" aria-autocomplete="list"` })}<ul class="ui-float" id="${id}" role="listbox" aria-label="맞는 도면"${open ? ' data-static' : ' hidden'}>${options(value, id)}</ul></div>`;
};

const recent = (p: Props, terms = recents) => {
  const none = p.state === 'empty';
  const item = (t: string) =>
    p.type === 'chips'
      ? `<li><span class="ui-chip" data-type="input"><button type="button" class="ui-recent-searches__term" data-term>${esc(t)}</button><button type="button" class="ui-chip__remove" data-remove aria-label="${esc(t)} 지우기">${icon('close', 's')}</button></span></li>`
      : `<li><button type="button" class="ui-recent-searches__term" data-term>${icon('history', 's')}<span>${esc(t)}</span></button><button type="button" class="ui-recent-searches__remove" data-remove aria-label="${esc(t)} 지우기">${icon('close', 's')}</button></li>`;
  return `<div ${attrs('recent-searches', p)} data-ui="recent-searches"><div class="ui-recent-searches__head"><span class="ui-label">최근 검색어</span><button type="button" class="ui-recent-searches__clear"${none ? ' hidden' : ''}>전체 삭제</button></div><ul class="ui-recent-searches__list">${none ? '' : terms.map(item).join('')}</ul><p class="ui-recent-searches__none"${none ? '' : ' hidden'}>최근 검색어가 없습니다</p></div>`;
};

const suggest = (p: Props, label = true) =>
  `<div ${attrs('suggested-searches', p)}>${label ? '<span class="ui-label">추천 검색어</span>' : ''}${
    p.type === 'ranked'
      ? `<ol class="ui-suggested-searches__list">${suggested.map(([t, trend], i) => `<li><button type="button" class="ui-suggested-searches__term" data-term="${t}"><i>${i + 1}</i><span>${t}</span>${trend === 'up' ? icon('arrow-up', 's') : trend === 'new' ? '<em>새로</em>' : icon('minus', 's')}</button></li>`).join('')}</ol>`
      : `<ul class="ui-suggested-searches__list" aria-label="추천 검색어">${suggested.map(([t]) => `<li><button type="button" class="ui-chip ui-suggested-searches__term" data-term="${t}">${t}</button></li>`).join('')}</ul>`
  }</div>`;

const filterChips = (
  p: Props,
  kinds = ['평면', '단면', '입면', '배치', '상세'],
  picked = ['평면'],
) =>
  `<div ${attrs('filter-chips', p)} role="group" aria-label="도면 종류" data-ui="filter-chips">${kinds.map((k) => `<button type="button" class="ui-chip" data-type="filter" data-value="${k}" aria-pressed="${picked.includes(k)}">${k}</button>`).join('')}<button type="button" class="ui-filter-chips__clear"${picked.length ? '' : ' hidden'}>지우기</button></div>`;

const sortControl = (p: Props, o: Props = {}) => {
  const open = p.expanded === 'true',
    cur = o.value || 'recent';
  return `<div ${attrs('sort-control', p)}${open ? '' : ' data-ui="menu sort-control"'} data-value="${cur}"><button type="button" class="ui-button ui-sort-control__button" data-variant="secondary" data-size="${p.size || 'm'}" aria-haspopup="menu" aria-expanded="${open}">${icon('arrow-up-down')}<span class="ui-sort-control__value">${sorts.find((s) => s[0] === cur)![1]}</span>${icon('chevron-down', 's')}</button><div class="ui-float" role="menu" aria-label="정렬 기준"${o.align ? ` data-align="${o.align}"` : ''}${open ? ' data-static' : ' hidden'}>${sorts.map(([v, t]) => `<button type="button" class="ui-opt" role="menuitemradio" aria-checked="${v === cur}" data-value="${v}">${t}</button>`).join('')}</div></div>`;
};
const sorted = (by: string) =>
  [...sheets].sort((a, b) =>
    by === 'recent'
      ? b.day.localeCompare(a.day)
      : by === 'name'
        ? a.name.localeCompare(b.name, 'ko')
        : a.code.localeCompare(b.code),
  );

const commandList = (q: string, id: string) => {
  const list = commands.filter((c) => has(c.label + ' ' + c.group, q));
  if (!list.length) return `<p class="ui-command-palette__none">맞는 명령이 없습니다</p>`;
  let group = '';
  return list
    .map((c, n) => {
      const head =
        c.group !== group
          ? `<p class="ui-command-palette__group" role="presentation">${c.group}</p>`
          : '';
      group = c.group;
      return (
        head +
        `<div class="ui-opt" role="option" id="${id}-${n}" aria-selected="${n === 0}" data-active="${n === 0}" data-said="${c.said}">${icon(c.glyph)}<span>${hit(c.label, q, 'bold')}</span>${c.keys ? `<kbd>${c.keys}</kbd>` : ''}</div>`
      );
    })
    .join('');
};
const palette = (p: Props, dialogId?: string) => {
  const id = UI.uid('cmd'),
    q = p.state === 'filtered' ? '도면' : p.state === 'empty' ? '인쇄' : '';
  const inner = `<div class="ui-command-palette__field">${icon('search')}<input type="text" role="combobox" aria-expanded="true" aria-controls="${id}" aria-autocomplete="list" aria-label="명령 찾기" placeholder="할 일 찾기" value="${q}" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div><div class="ui-command-palette__list" id="${id}" role="listbox" aria-label="명령">${commandList(q, id)}</div><div class="ui-command-palette__foot"><span><kbd>↑</kbd><kbd>↓</kbd>이동</span><span><kbd>Enter</kbd>실행</span></div>`;
  return dialogId
    ? `<dialog class="ui-layer ui-command-palette" id="${dialogId}" aria-label="명령 찾기" data-ui="command-palette">${inner}</dialog>`
    : `<div ${attrs('command-palette', p, 'ui-layer')} data-static role="dialog" aria-label="명령 찾기" data-ui="command-palette">${inner}</div>`;
};

const count = (scope: string, q: string) =>
  (scope === '전체' ? Object.values(places).flat() : places[scope]!).filter((t) => has(t, q))
    .length;
const scopeTabs = (cur: string) =>
  `<div class="ui-search-scope__tabs" role="radiogroup" aria-label="찾을 곳" data-ui="radios">${scopes.map((s) => `<button type="button" role="radio" aria-checked="${s === cur}" tabindex="${s === cur ? 0 : -1}" data-value="${s}">${s}<i>${count(s, '')}</i></button>`).join('')}</div>`;
const searchScope = (p: Props, both?: boolean) => {
  const cur = '도면';
  const menu = `<div class="ui-search-scope__menu" data-ui="menu"><button type="button" class="ui-search-scope__button" aria-haspopup="menu" aria-expanded="false" aria-label="찾을 곳: ${cur}"><span>${cur}</span>${icon('chevron-down', 's')}</button><div class="ui-float" role="menu" aria-label="찾을 곳" hidden>${scopes.map((s) => `<button type="button" class="ui-opt" role="menuitemradio" aria-checked="${s === cur}" data-value="${s}">${s}</button>`).join('')}</div></div>`;
  const field = bar({ placeholder: `${cur}에서 찾기`, label: '찾을 말' });
  return `<div ${attrs('search-scope', p)} data-ui="search-scope" data-scope="${cur}">${p.type === 'tabs' && !both ? field + scopeTabs(cur) : `<div class="ui-search-scope__row">${menu}${field}</div>${both ? scopeTabs(cur) : ''}`}</div>`;
};

export const search: Topic = {
  id: 'search',
  ko: '검색',
  en: 'Search',
  group: 'parts',
  note: '찾고, 거르고, 순서를 바꾸는 것',
  items: [
    {
      id: 'search-bar',
      ko: '검색창',
      en: 'Search bar',
      also: ['서치바', '검색 필드', '검색 상자'],
      keywords: [
        '돋보기가 있는 입력 칸',
        '찾는 칸',
        '엑스로 지우는 칸',
        '글자를 치면 목록이 걸러짐',
      ],
      use: '이름을 쳐서 목록에서 찾을 때.',
      diff: { autocomplete: '후보 목록 없이 칸만 있다', 'text-field': '돋보기와 지우기가 붙는다' },
      props: { state: ['default', 'hover', 'focus', 'filled', 'disabled'], shape: ['box', 'pill'] },
      labels: { filled: '글자 있음', box: '네모', pill: '알약' },
      parts: {
        돋보기: 'search-icon',
        입력: 'input',
        '결과 수': 'result-count',
        지우기: 'clear-button',
      },
      slots: { props: ['result-count'] },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/ink-4',
        'type/small',
        'radius/s',
        'radius/pill',
        'motion/fast',
      ],
      wide: true,
      render: (p) =>
        bar({
          state: p.state,
          shape: p.shape,
          value: p.state === 'filled' ? '평면' : '',
          landmark: true,
        }),
      stage: () =>
        `<div class="demo-search-stack" data-ui="search-filter">${bar({ landmark: true })}<ul class="demo-search-rows">${rows(sheets)}</ul></div>`,
    },
    {
      id: 'autocomplete',
      ko: '자동완성',
      en: 'Autocomplete',
      also: ['서제스트', '타입어헤드', '검색어 자동완성', '콤보박스'],
      keywords: [
        '치는 동안 아래에 뜨는 목록',
        '글자를 치면 후보가 나옴',
        '친 글자가 굵게 보임',
        '화살표로 고르는 후보',
      ],
      use: '치는 동안 맞는 후보를 보여 줄 때.',
      diff: {
        'search-bar': '치는 동안 후보 목록이 뜬다',
        select: '글자를 쳐서 후보를 좁힌다',
        'suggested-searches': '친 글자에 맞춰 바뀐다',
      },
      props: { expanded: ['false', 'true'], state: ['default', 'empty'] },
      labels: { empty: '맞는 것 없음' },
      parts: { 입력: 'input', '후보 목록': 'listbox', 후보: 'option', '친 글자': 'typed-part' },
      tokens: [
        'color/hover',
        'color/ink-2',
        'color/ink-3',
        'type/body',
        'type/small',
        'font/mono',
        'space/1',
        'space/4',
      ],
      wide: true,
      render: (p) => autocomplete(p),
      stage: () =>
        `<div class="demo-search-peek" data-ui="search-peek">${autocomplete({ expanded: 'false', state: 'default' }, { value: '면' })}</div>`,
    },
    {
      id: 'recent-searches',
      ko: '최근 검색어',
      en: 'Recent searches',
      also: ['검색 기록', '최근 검색'],
      keywords: [
        '시계 아이콘이 붙은 지난 검색어',
        '전에 찾은 말 목록',
        '엑스로 하나씩 지움',
        '전체 삭제',
      ],
      use: '전에 찾은 말을 다시 누르게 할 때.',
      diff: { 'suggested-searches': '내가 전에 찾은 말이다' },
      props: { type: ['list', 'chips'], state: ['default', 'empty'] },
      labels: { list: '줄', chips: '칩', empty: '기록 없음' },
      parts: { 머리: 'header', 검색어: 'term', 지우기: 'remove', '전체 삭제': 'clear-all' },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'type/body',
        'type/small',
        'space/1',
        'space/2',
        'space/4',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'motion/fast',
      ],
      wide: true,
      render: (p) => recent(p),
      stage: () =>
        `<div class="demo-search-stack" data-ui="search-recent">${recent({ type: 'list', state: 'default' }, recents.slice(0, 2))}</div>`,
    },
    {
      id: 'suggested-searches',
      ko: '추천 검색어',
      en: 'Suggested searches',
      also: ['인기 검색어', '연관 검색어', '검색어 제안'],
      keywords: ['칩으로 늘어선 추천 말', '많이 찾는 말', '누르면 바로 검색', '순위가 붙은 검색어'],
      use: '무엇을 찾을지 모를 때 먼저 권할 때.',
      diff: {
        'recent-searches': '내 기록이 아니라 권하는 말',
        autocomplete: '치기 전에 미리 보인다',
      },
      props: { type: ['chips', 'ranked'] },
      labels: { chips: '칩', ranked: '순위' },
      parts: { 제목: 'title', 검색어: 'term', 순위: 'rank', 오르내림: 'trend' },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink-2',
        'color/ink-3',
        'type/body',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'motion/fast',
      ],
      wide: true,
      render: (p) => suggest(p),
      stage: () =>
        `<div class="demo-search-stack" style="gap:var(--space-2)" data-ui="search-suggest">${bar()}${suggest({ type: 'chips' }, false)}</div>`,
    },
    {
      id: 'filter-chips',
      ko: '필터 칩',
      en: 'Filter chips',
      also: ['칩 필터', '필터 바', '퀵 필터'],
      keywords: [
        '목록 위에 늘어선 알약 단추',
        '누르면 조건이 켜짐',
        '결과 수가 바뀜',
        '여러 개 켜고 끄기',
      ],
      use: '조건을 눌러 목록을 바로 거를 때.',
      diff: {
        chip: '칩 여러 개로 목록을 거른다',
        tag: '눌러서 조건을 켜고 끈다',
        badge: '수가 아니라 조건',
        'sort-control': '순서가 아니라 수를 줄인다',
        'status-count': '상태별 개수가 붙은 칸, 상태만 거른다',
      },
      props: { selection: ['multi', 'single'], overflow: ['wrap', 'scroll'] },
      labels: {
        selection: '고르기',
        multi: '여러 개',
        single: '하나만',
        overflow: '넘칠 때',
        wrap: '줄바꿈',
        scroll: '옆으로 밀기',
      },
      parts: { 칩: 'chip', 지우기: 'clear-all', '결과 수': 'result-count' },
      slots: {},
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'type/label',
        'space/2',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'motion/fast',
      ],
      wide: true,
      render: (p) => filterChips(p),
      stage: () =>
        `<div class="demo-search-stack" data-ui="search-facets"><div class="demo-search-bar">${filterChips({ selection: 'multi', overflow: 'wrap' }, ['평면', '단면', '입면'], [])}<output class="demo-search-count">6건</output></div><ul class="demo-search-rows">${rows(sheets)}</ul></div>`,
    },
    {
      id: 'sort-control',
      ko: '정렬',
      en: 'Sort control',
      also: ['정렬 메뉴', '소트', '정렬 기준'],
      keywords: [
        '최신순 이름순 고르는 단추',
        '위아래 화살표 단추',
        '순서 바꾸기',
        '목록 오른쪽 위 작은 메뉴',
      ],
      use: '같은 목록의 순서만 바꿀 때.',
      diff: {
        'filter-chips': '줄이지 않고 순서만 바꾼다',
        select: '값이 아니라 목록 순서를 정한다',
        'sort-indicator': '표 머리줄 밖에 따로 있다',
      },
      props: { expanded: ['false', 'true'], size: ['m', 's'] },
      parts: { 단추: 'button', '지금 기준': 'current-value', 메뉴: 'menu', 기준: 'option' },
      slots: {},
      tokens: ['color/hover', 'color/ink-3', 'type/body', 'space/1', 'motion/fast'],
      render: (p) => sortControl(p),
      stage: () =>
        `<div class="demo-search-stack" data-ui="search-sort"><div class="demo-search-bar"><span class="ui-label">도면 6장</span>${sortControl({ expanded: 'false', size: 's' }, { align: 'end' })}</div><ul class="demo-search-rows">${rows(sorted('recent'), 'day')}</ul></div>`,
    },
    {
      id: 'match-highlight',
      ko: '검색어 강조',
      en: 'Match highlight',
      also: ['검색어 하이라이트', '키워드 강조', '매치 하이라이트'],
      keywords: [
        '찾은 글자에 형광펜',
        '맞는 부분만 굵게',
        '결과에서 색칠된 글자',
        '찾은 말에 밑줄',
      ],
      use: '찾은 말이 어디 있는지 보일 때.',
      diff: { highlight: '찾은 말에만 저절로 칠해진다' },
      props: { type: ['mark', 'bold', 'underline'] },
      labels: { mark: '형광펜', bold: '굵게', underline: '밑줄' },
      tokens: ['color/ink', 'color/warn', 'radius/s'],
      render: (p) => `<span>${hit('1층 평면도', '평면', p.type)}</span>`,
      stage: () =>
        `<div class="demo-search-stack" data-ui="search-mark">${bar({ value: '평면', placeholder: '찾을 말' })}<ul class="demo-search-rows">${lines.map((t) => `<li><span>${hit(t, '평면')}</span></li>`).join('')}</ul></div>`,
    },
    {
      id: 'command-palette',
      ko: '커맨드 팔레트',
      en: 'Command palette',
      also: ['명령 팔레트', '커맨드 K', '빠른 실행', '스포트라이트'],
      keywords: [
        '화면 가운데 뜨는 명령 목록',
        '글자를 쳐서 기능 실행',
        '단축키가 옆에 적힌 목록',
        'Ctrl K로 뜨는 검색 창',
      ],
      use: '키보드로 기능을 찾아 실행할 때.',
      diff: {
        'search-bar': '내용이 아니라 할 일을 찾는다',
        modal: '찾는 칸과 명령 목록만 있다',
        autocomplete: '화면 가운데 창으로 뜬다',
      },
      props: { state: ['default', 'filtered', 'empty'] },
      labels: { filtered: '거른 뒤', empty: '맞는 것 없음' },
      parts: {
        '찾는 칸': 'input',
        '묶음 이름': 'group-label',
        명령: 'command',
        단축키: 'shortcut',
        발: 'footer-hint',
      },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/body',
        'type/input-touch',
        'type/small',
        'font/sans',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'space/5',
        'size/control',
        'size/hit-touch',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => palette(p),
      stage: () => {
        const id = UI.uid('palette'),
          c = commands;
        return `<button type="button" class="demo-search-palette" data-open="#${id}" aria-haspopup="dialog" aria-label="커맨드 팔레트 열기"><span class="ui-layer ui-command-palette" data-static aria-hidden="true"><span class="ui-command-palette__field">${icon('search')}<span class="ui-command-palette__hint">할 일 찾기</span><kbd>Esc</kbd></span><span class="ui-command-palette__list">${[c[0]!, c[1]!].map((x, i) => `<span class="ui-opt"${i === 0 ? ' data-active="true"' : ''}>${icon(x.glyph)}<span>${x.label}</span></span>`).join('')}</span></span></button>${palette({ state: 'default' }, id)}`;
      },
    },
    {
      id: 'search-scope',
      ko: '검색 범위',
      en: 'Search scope',
      also: ['스코프', '범위 선택', '검색 대상', '검색 탭'],
      keywords: [
        '어디에서 찾을지 고르는 단추',
        '검색창 앞에 붙은 작은 메뉴',
        '전체 도면 사진 가운데 고르기',
        '찾는 곳 바꾸기',
      ],
      use: '어디에서 찾을지 먼저 고르게 할 때.',
      diff: {
        'filter-chips': '결과가 아니라 찾을 곳을 고른다',
        'top-tabs': '화면이 아니라 찾을 곳을 바꾼다',
      },
      props: { type: ['prefix', 'tabs'] },
      labels: { prefix: '칸 앞 메뉴', tabs: '칸 아래 탭' },
      parts: {
        '범위 단추': 'scope-button',
        '범위 메뉴': 'scope-menu',
        입력: 'input',
        '범위 탭': 'scope-tabs',
        건수: 'count',
      },
      tokens: [
        'color/ground-2',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'type/body',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'size/control',
        'radius/s',
        'line/hair',
        'line/strong',
        'motion/fast',
      ],
      wide: true,
      render: (p) => searchScope(p),
      stage: () => searchScope({ type: 'prefix' }, true),
    },
  ],
};

/* search-bar: the cross shows while there is text; the cross and Escape clear the field */
UI.part('search-bar', (el) => {
  const input = $('input', el),
    clear = $('.ui-search-bar__clear', el);
  const sync = () => {
    clear.hidden = !input.value || input.disabled;
  };
  const wipe = () => {
    input.value = '';
    typed(input);
    input.focus();
  };
  on(input, 'input', sync);
  on(clear, 'click', wipe);
  on(input, 'keydown', (e) => {
    if (e.key === 'Escape' && input.value && !e.defaultPrevented) {
      e.preventDefault();
      e.stopPropagation();
      wipe();
    }
  });
  sync();
});

/* autocomplete: a combobox. Focus stays in the field; the arrows move the active option */
UI.part('autocomplete', (el) => {
  const input = $('input', el),
    list = $('[role=listbox]', el);
  if (list.hasAttribute('data-static')) return;
  let at = -1;
  const opts = () => $$('[role=option]:not([aria-disabled])', list);
  const point = (i: number) => {
    const o = opts();
    at = o.length && i >= -1 ? (i + o.length) % o.length : -1;
    o.forEach((x, n) => {
      x.setAttribute('aria-selected', String(n === at));
      x.dataset.active = String(n === at);
    });
    if (o[at]) {
      input.setAttribute('aria-activedescendant', o[at]!.id);
      o[at]!.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };
  const outside = (e: any) => {
    if (!el.contains(e.target)) shut();
  };
  const open = () => {
    if (!list.hidden) return;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
  };
  const shut = () => {
    if (list.hidden) return;
    point(-2);
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
  };
  const draw = () => {
    list.innerHTML = options(input.value, list.id);
    at = -1;
    input.removeAttribute('aria-activedescendant');
  };
  const pick = (o: El) => {
    input.value = o.dataset.value!;
    typed(input);
    shut();
    fire(el, 'ui-pick', o.dataset.value);
  };
  on(input, 'input', () => {
    draw();
    open();
  });
  on(input, 'click', open);
  on(input, 'keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      open();
      point(e.key === 'ArrowDown' ? at + 1 : at <= 0 ? opts().length - 1 : at - 1);
    } else if (e.key === 'Enter' && !list.hidden && at >= 0) {
      e.preventDefault();
      pick(opts()[at]!);
    } else if (e.key === 'Escape' && !list.hidden) {
      e.preventDefault();
      e.stopPropagation();
      shut();
    } else if (e.key === 'Tab') shut();
  });
  on(list, 'pointerdown', (e) => e.preventDefault());
  on(list, 'click', (e) => {
    const o = e.target.closest('[role=option]:not([aria-disabled])');
    if (o) pick(o);
  });
});

/* recent-searches: a term moves to the top when used; the cross removes one; "전체 삭제" clears, with a way back */
UI.part('recent-searches', (el) => {
  const list = $('.ui-recent-searches__list', el),
    none = $('.ui-recent-searches__none', el),
    clear = $('.ui-recent-searches__clear', el);
  const sync = () => {
    const empty = !list.children.length;
    none.hidden = !empty;
    clear.hidden = empty;
    el.dataset.state = empty ? 'empty' : 'default';
  };
  on(el, 'click', (e) => {
    const li = e.target.closest('li');
    if (li && e.target.closest('[data-remove]')) {
      const next = li.nextElementSibling || li.previousElementSibling;
      li.remove();
      sync();
      const to = next ? $('[data-term]', next) : null;
      if (to) to.focus();
    } else if (li && e.target.closest('[data-term]')) {
      list.prepend(li);
      const term = $('[data-term]', li);
      term.focus();
      fire(el, 'ui-pick', term.textContent.trim());
    } else if (e.target.closest('.ui-recent-searches__clear')) {
      const kept = Array.from(list.children);
      list.replaceChildren();
      sync();
      UI.snackbar('최근 검색어를 모두 지웠습니다', {
        action: '되돌리기',
        onAction: () => {
          list.append(...kept);
          sync();
        },
      });
    }
  });
});

/* filter-chips: chips (and status counts) turn on and off; with data-selection="single" one at a time.
   aria-pressed is the live state; a data-selected written at the start is kept in step with it. */
UI.part('filter-chips', (el) => {
  const chips = () => $$('.ui-chip, .ui-status-count', el),
    press = (x: El, v: boolean) => {
      x.setAttribute('aria-pressed', String(v));
      if (x.dataset.selected) x.dataset.selected = String(v);
    },
    clear = $('.ui-filter-chips__clear', el);
  const tell = () => {
    const picked = chips()
      .filter((c) => c.getAttribute('aria-pressed') === 'true')
      .map((c) => c.dataset.value);
    if (clear) clear.hidden = !picked.length;
    fire(el, 'ui-filter', picked);
  };
  on(el, 'click', (e) => {
    const c = e.target.closest('.ui-chip, .ui-status-count');
    if (c) {
      const now = c.getAttribute('aria-pressed') !== 'true';
      if (el.dataset.selection === 'single') chips().forEach((x) => press(x, false));
      press(c, now);
      tell();
    } else if (e.target.closest('.ui-filter-chips__clear')) {
      chips().forEach((x) => press(x, false));
      tell();
      chips()[0]!.focus();
    }
  });
});

/* sort-control: the shared menu does the opening; this writes the choice on the button */
UI.part('sort-control', (el) => {
  on(el, 'ui-pick', (e) => {
    const it = e.detail;
    if (!it || !it.dataset) return;
    el.dataset.value = it.dataset.value;
    $('.ui-sort-control__value', el).textContent = it.textContent;
    fire(el, 'ui-sort', it.dataset.value);
  });
});

/* command-palette: typing filters the commands, the arrows move, Enter runs.
   As a <dialog> it closes first and says what it did once it is gone. */
UI.part('command-palette', (el) => {
  const input = $('input', el),
    list = $('[role=listbox]', el),
    dlg = el.matches('dialog') ? el : null;
  let at = 0,
    said = '';
  const opts = () => $$('[role=option]', list);
  const point = (i: number) => {
    const o = opts();
    if (!o.length) return input.removeAttribute('aria-activedescendant');
    at = (i + o.length) % o.length;
    o.forEach((x, n) => {
      x.setAttribute('aria-selected', String(n === at));
      x.dataset.active = String(n === at);
    });
    input.setAttribute('aria-activedescendant', o[at]!.id);
    o[at]!.scrollIntoView({ block: 'nearest' });
  };
  const draw = () => {
    list.innerHTML = commandList(input.value, list.id);
    at = 0;
    const first = opts()[0];
    first
      ? input.setAttribute('aria-activedescendant', first.id)
      : input.removeAttribute('aria-activedescendant');
  };
  const run = (o: El | undefined) => {
    if (!o) return;
    if (dlg) {
      said = o.dataset.said!;
      UI.close(dlg);
    } else UI.toast(o.dataset.said!);
  };
  on(input, 'input', draw);
  on(el, 'keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      point(at + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(opts()[at]);
    }
  });
  on(list, 'pointerdown', (e) => e.preventDefault());
  on(list, 'click', (e) => run(e.target.closest('[role=option]')));
  if (dlg)
    on(dlg, 'close', () => {
      input.value = '';
      draw();
      if (said) {
        UI.toast(said);
        said = '';
      }
    });
});

/* search-scope: the menu in front of the field and the tabs under it name the same choice */
UI.part('search-scope', (el) => {
  const input = $('input', el),
    button = $('.ui-search-scope__button', el),
    tabs = $('.ui-search-scope__tabs', el);
  const set = (s: string) => {
    el.dataset.scope = s;
    input.placeholder = `${s}에서 찾기`;
    if (button) {
      $('span', button).textContent = s;
      button.setAttribute('aria-label', `찾을 곳: ${s}`);
    }
    $$('[role=menuitemradio]', el).forEach((x) =>
      x.setAttribute('aria-checked', String(x.dataset.value === s)),
    );
    if (tabs)
      $$('[role=radio]', tabs).forEach((x) => {
        const now = x.dataset.value === s;
        x.setAttribute('aria-checked', String(now));
        x.tabIndex = now ? 0 : -1;
      });
    fire(el, 'ui-scope', s);
  };
  on(el, 'ui-pick', (e) => {
    const s = e.detail && e.detail.dataset && e.detail.dataset.value;
    if (s && s !== el.dataset.scope) set(s);
  });
  on(input, 'input', () => {
    if (tabs)
      $$('[role=radio]', tabs).forEach((x) => {
        $('i', x).textContent = count(x.dataset.value!, input.value) as any;
      });
  });
});

/* ---------- sample-only parts ---------- */

/* search-filter: the rows under the search bar follow what is typed */
UI.part('search-filter', (el) => {
  const input = $('input', el),
    list = $('.demo-search-rows', el),
    out = $('.ui-search-bar__count', el);
  on(input, 'input', () => {
    const q = input.value.trim(),
      found = find(q);
    list.innerHTML = found.length ? rows(found) : '<li data-none>맞는 도면이 없습니다</li>';
    out.textContent = q ? `${found.length}건` : '';
  });
});

/* search-peek: while the list is closed the cell shows its top as a still piece */
UI.part('search-peek', (el) => {
  const list = $('[role=listbox]', el),
    input = $('input', el);
  const sync = () => {
    list.inert = list.hidden as boolean;
    el.dataset.expanded = String(!list.hidden);
  };
  new MutationObserver(sync).observe(list, { attributes: true, attributeFilter: ['hidden'] });
  on(el, 'click', (e) => {
    if (list.hidden && !e.target.closest('.ui-search-bar')) {
      input.focus();
      input.click();
    }
  });
  sync();
});

/* search-recent: says what a pressed term would do */
UI.part('search-recent', (el) =>
  on(el, 'ui-pick', (e) => UI.toast(`'${e.detail}'(으)로 다시 찾습니다`)),
);

/* search-suggest: a pressed term goes into the field and the field shows how many it finds */
UI.part('search-suggest', (el) => {
  const input = $('input', el),
    out = $('.ui-search-bar__count', el);
  on(input, 'input', () => {
    const q = input.value.trim();
    out.textContent = q ? `${find(q).length}건` : '';
  });
  on(el, 'click', (e) => {
    const t = e.target.closest('[data-term]');
    if (!t) return;
    input.value = t.dataset.term;
    typed(input);
    input.focus();
  });
});

/* search-facets: the chips cut the rows down and the count follows */
UI.part('search-facets', (el) => {
  const list = $('.demo-search-rows', el),
    out = $('.demo-search-count', el);
  on(el, 'ui-filter', (e) => {
    const found = e.detail.length ? sheets.filter((s) => e.detail.includes(s.kind)) : sheets;
    list.innerHTML = rows(found);
    out.textContent = `${found.length}건`;
  });
});

/* search-sort: the same rows in the chosen order */
UI.part('search-sort', (el) =>
  on(el, 'ui-sort', (e) => {
    $('.demo-search-rows', el).innerHTML = rows(
      sorted(e.detail),
      e.detail === 'recent' ? 'day' : 'code',
    );
  }),
);

/* search-mark: the highlight moves as the query changes; lines without it go quiet */
UI.part('search-mark', (el) => {
  const input = $('input', el),
    list = $('.demo-search-rows', el),
    out = $('.ui-search-bar__count', el);
  const draw = () => {
    const q = input.value.trim();
    list.innerHTML = lines
      .map((t) => `<li data-dim="${!!q && !has(t, q)}"><span>${hit(t, q)}</span></li>`)
      .join('');
    out.textContent = q ? `${$$('mark', list).length}곳` : '';
  };
  on(input, 'input', draw);
  draw();
});
