/* Topic: 빈 화면 (Empty states). Registry and behaviour; the look is in empty.css.
   Every item is the shared layout .ui-empty-state (a quiet icon, one line, a note, one action) with
   what its own situation adds. In a sample the action resolves the state: the list appears,
   and something in the filled screen leads back to the empty one. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, esc, $, $$, on } = UI;
const btn = UI.button;

/* the shared layout. what = { icon, text, note, action }; text and note may hold markup */
const empty = (id: string, p: Props, what: Props) =>
  `<div ${attrs(id, p, 'ui-empty-state')}><span class="ui-empty-state__icon">${icon(what.icon)}</span><div class="ui-empty-state__body"><p class="ui-empty-state__text">${what.text}</p>${what.note ? `<p class="ui-empty-state__note">${what.note}</p>` : ''}<div class="ui-empty-state__action">${what.action}</div></div></div>`;
const act = (label: string, o = {}) => btn({ size: 's', label, ...o });

/* the situations */
const said: { offline: Record<string, string>; locked: Record<string, string> } = {
  offline: {
    default: '인터넷 연결이 끊겼습니다',
    retrying: '인터넷 연결이 끊겼습니다',
    failed: '아직 연결되지 않았습니다',
  },
  locked: { locked: '심사평이 잠겨 있습니다', unlocked: '심사평이 열렸습니다' },
};
const firstUse = (p: Props) =>
  empty('first-use-empty', p, {
    icon: 'file',
    text: '아직 올린 도면이 없습니다',
    note: '도면을 올리면 여기에 모입니다',
    action: act('첫 도면 올리기', { variant: 'primary', icon: 'start', glyph: 'plus' }),
  });
const noSearch = (p: Props, note = true, word = '입면 상세') =>
  empty('no-search-results', p, {
    icon: 'search',
    text: `<b>‘${esc(word)}’</b> 결과가 없습니다`,
    note: note ? '다른 낱말로 찾아 보세요' : '',
    action: act('검색어 지우기'),
  });
const noFilter = (p: Props, note = true) =>
  empty('no-filter-results', p, {
    icon: 'filter',
    text: '맞는 도면이 없습니다',
    note: note ? '켜 둔 조건 <b>단면</b> <b>A3</b>' : '',
    action: act('거르기 지우기'),
  });
const offline = (p: Props) =>
  empty('offline-state', p, {
    icon: 'wifi-off',
    text: said.offline[p.state] || said.offline.default,
    action: act(p.state === 'retrying' ? '연결하는 중' : '다시 시도', {
      icon: 'start',
      glyph: 'refresh',
    }),
  });
const permission = (p: Props) =>
  empty(
    'permission-request',
    p,
    p.state === 'denied'
      ? {
          icon: 'pin',
          text: '위치 권한이 꺼져 있습니다',
          note: '설정에서 다시 켤 수 있습니다',
          action: act('설정 열기'),
        }
      : {
          icon: 'pin',
          text: '주변 현장을 보려면 위치 권한이 필요합니다',
          action: act('위치 허용', { variant: 'primary' }),
        },
  );
const allDone = (p: Props) =>
  empty('all-done', p, {
    icon: 'check-circle',
    text: '오늘 할 일을 모두 마쳤습니다',
    note: '3개를 끝냈습니다',
    action: act('할 일 더하기', { icon: 'start', glyph: 'plus' }),
  });
const afterDelete = (p: Props) =>
  empty('after-delete', p, {
    icon: 'trash',
    text: '도면을 모두 지웠습니다',
    action: act('되돌리기', { icon: 'start', glyph: 'undo' }),
  });
const error = (p: Props) =>
  empty('error-state', p, {
    icon: 'alert',
    text: '도면을 열지 못했습니다',
    note: '서버 응답 없음 <code>503</code>',
    action: act(p.state === 'retrying' ? '불러오는 중' : '다시 시도', {
      icon: 'start',
      glyph: 'refresh',
    }),
  });
/* gone: what was asked for is no longer there: it was deleted, its time ended, or the address no longer leads to
   it. Trying again does not help, and nothing is undone here; the action leads elsewhere. */
const goneSaid: Record<string, { icon: string; text: string; note: string; go: string }> = {
  'broken-link': {
    icon: 'link',
    text: '이 주소로는 찾을 수 없습니다',
    note: '옮겨졌거나 주소가 바뀌었을 수 있습니다',
    go: '도면 목록으로',
  },
  deleted: {
    icon: 'file-x',
    text: '이 도면은 지워졌습니다',
    note: '12.12에 지워졌습니다',
    go: '도면 목록으로',
  },
  ended: {
    icon: 'clock',
    text: '접수가 끝났습니다',
    note: '12.10 17:00에 마감했습니다',
    go: '다른 접수 보기',
  },
};
const gone = (p: Props) => {
  const s = goneSaid[p.reason] ?? goneSaid['broken-link']!;
  return empty('gone-state', p, {
    icon: s.icon,
    text: s.text,
    note: s.note,
    action: act(s.go, { icon: 'start', glyph: 'arrow-left' }),
  });
};
const locked = (p: Props) =>
  empty(
    'locked-state',
    p,
    p.state === 'unlocked'
      ? {
          icon: 'lock-open',
          text: said.locked.unlocked,
          note: '제출을 마쳤습니다',
          action: act('심사평 보기', { variant: 'primary' }),
        }
      : {
          icon: 'lock',
          text: said.locked.locked,
          note: '제출을 마치면 열립니다',
          action: act('제출 마치기', { variant: 'primary' }),
        },
  );

/* props of the samples: a piece of a screen with an empty view and a filled one */
const docs = [
  { t: '배치도', m: 'A-001', kind: '배치', size: 'A3' },
  { t: '1층 평면도', m: 'A-101', kind: '평면', size: 'A1' },
  { t: '단면도', m: 'A-201', kind: '단면', size: 'A1' },
];
const row = (d: { t: string; m: string }, glyph = 'file', tail = '') =>
  `<li class="demo-empty-row">${icon(glyph, 's')}<span>${d.t}</span><i>${d.m}</i>${tail}</li>`;
const rowBtn = (glyph: string, label: string) =>
  `<button type="button" aria-label="${label}" title="${label}">${icon(glyph, 's')}</button>`;
const headBtn = (glyph: string, label: string) =>
  `<button type="button" class="ui-button" data-variant="ghost" data-size="s" data-icon="only" aria-label="${label}" title="${label}">${icon(glyph)}</button>`;
const head = (title: string, n: string, control = '') =>
  `<div class="demo-empty-head"><b>${title}</b><i>${n}</i>${control}</div>`;
const filled = (headHTML: string, rows = '') =>
  `<div class="demo-empty-filled">${headHTML}<ul class="demo-empty-list">${rows}</ul></div>`;
const screen = (name: string, inner: string) =>
  `<div class="demo-empty-screen" data-ui="empty-${name}" data-view="empty" aria-live="polite">${inner}</div>`;

/* the roles of the shared layout, then what an item's own block adds, in the order of the role registry (`ui` of
   src/tokens/tokens.ts). The order is written here because the catalogue registers the roles after the browser build
   that holds this topic. A list made
   by roles() is left alone by scripts/sync-tokens.ts: this topic's roles are those of its shared layout. */
const ORDER = [
  'color/hover',
  'color/ink',
  'color/ink-2',
  'color/ink-3',
  'color/ink-4',
  'color/danger',
  'type/title',
  'type/body',
  'type/small',
  'font/mono',
  'space/1',
  'space/2',
  'space/3',
  'radius/s',
  'radius/m',
  'motion/slow',
];
const roles = (...own: string[]): string[] => {
  const all = [
    'color/hover',
    'color/ink',
    'color/ink-3',
    'type/title',
    'type/body',
    'type/small',
    'space/1',
    'space/2',
    'space/3',
    'radius/s',
    'radius/m',
    ...own,
  ];
  return [...new Set(all)].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
};
const base = { 아이콘: 'icon', 글: 'message', 버튼: 'action' };
const layout = { stack: '쌓기', row: '나란히' };

export const emptyTopic: Topic = {
  id: 'empty',
  ko: '빈 화면',
  en: 'Empty states',
  group: 'parts',
  note: '보여 줄 것이 없을 때 그 자리를 채우는 것',
  items: [
    {
      id: 'first-use-empty',
      ko: '첫 사용 빈 화면',
      en: 'First-use empty state',
      also: ['엠티 스테이트', '빈 상태', '제로 스테이트'],
      keywords: [
        '아무것도 없을 때 나오는 아이콘과 글',
        '처음이라 텅 빈 화면',
        '버튼 하나만 있는 빈 화면',
        '아직 없습니다 안내',
      ],
      use: '처음이라 비었을 때. 첫 일을 권한다.',
      diff: {
        'all-done': '아직 시작하지 않은 것',
        'no-search-results': '찾기 전부터 비어 있다',
        'gone-state': '있다가 없어진 게 아니라 처음부터 없음',
      },
      props: { layout: ['stack', 'row'] },
      labels: layout,
      parts: { ...base, 안내: 'note' },
      slots: { children: 'message', props: ['note', 'action'] },
      tokens: roles(),
      render: firstUse,
      stage: () =>
        screen(
          'first-use',
          firstUse({ layout: 'stack' }) + filled(head('도면', '0', headBtn('plus', '도면 올리기'))),
        ),
    },
    {
      id: 'no-search-results',
      ko: '검색 결과 없음',
      en: 'No search results',
      also: ['노 리절트', '결과 없음 화면', '검색 빈 화면'],
      keywords: [
        '찾는 말이 없을 때 나오는 화면',
        '검색했는데 아무것도 안 나옴',
        '친 낱말을 다시 보여 주는 안내',
        '검색어 지우기 버튼',
      ],
      use: '찾는 말에 맞는 것이 없을 때.',
      diff: { 'no-filter-results': '낱말로 찾았다', 'first-use-empty': '있는데 못 찾은 것' },
      props: { layout: ['row', 'stack'] },
      labels: layout,
      parts: { ...base, '찾은 말': 'query', 안내: 'note' },
      slots: { children: 'message', props: ['query', 'note', 'action'] },
      tokens: roles(),
      render: (p) => noSearch(p),
      stage: () =>
        screen(
          'search',
          `<label class="demo-empty-find">${icon('search', 's')}<input type="search" value="입면 상세" aria-label="도면 이름으로 찾기" autocomplete="off" spellcheck="false"></label>` +
            noSearch({ layout: 'row' }, false) +
            filled(''),
        ),
    },
    {
      id: 'no-filter-results',
      ko: '필터 결과 없음',
      en: 'No filter results',
      also: ['조건 결과 없음', '필터 빈 화면'],
      keywords: [
        '조건을 걸었더니 아무것도 안 남음',
        '켜 둔 조건을 보여 주는 빈 화면',
        '거르기 지우기 버튼',
        '필터를 다 끄는 버튼',
      ],
      use: '거른 조건에 맞는 것이 없을 때.',
      diff: { 'no-search-results': '조건으로 걸렀다', 'filter-chips': '조건을 켠 결과가 빈 화면' },
      props: { layout: ['row', 'stack'] },
      labels: layout,
      parts: { ...base, '켜 둔 조건': 'active-filters' },
      slots: { children: 'message', props: ['active-filters', 'action'] },
      tokens: roles('color/ink-2'),
      render: (p) => noFilter(p),
      stage: () =>
        screen(
          'filter',
          `<div class="demo-empty-chips" role="group" aria-label="거르는 조건">${[
            ['평면', false],
            ['단면', true],
            ['A3', true],
          ]
            .map(
              ([t, pressed]) =>
                `<button type="button" class="ui-chip" data-type="filter" data-value="${t}" aria-pressed="${pressed}">${t}</button>`,
            )
            .join('')}</div>` +
            noFilter({ layout: 'row' }, false) +
            filled(''),
        ),
    },
    {
      id: 'offline-state',
      ko: '오프라인 화면',
      en: 'Offline state',
      also: ['연결 끊김', '네트워크 오류 화면'],
      keywords: [
        '와이파이에 빗금 친 아이콘',
        '인터넷이 끊겼을 때 화면',
        '다시 시도 버튼이 도는 화면',
        '연결 안 됨 안내',
      ],
      use: '인터넷이 끊겨 보여 줄 수 없을 때.',
      diff: { 'error-state': '서버가 아니라 내 연결 문제' },
      props: { layout: ['stack', 'row'], state: ['default', 'retrying', 'failed'] },
      labels: { ...layout, retrying: '다시 시도 중', failed: '또 실패' },
      parts: base,
      tokens: roles('motion/slow'),
      render: offline,
      stage: () =>
        screen(
          'offline',
          offline({ layout: 'stack', state: 'default' }) +
            filled(
              head('도면', '3', headBtn('wifi', '연결 끊어 보기')),
              docs.map((d) => row(d)).join(''),
            ),
        ),
    },
    {
      id: 'permission-request',
      ko: '권한 요청 화면',
      en: 'Permission request',
      also: ['권한 없음 화면', '접근 허용 안내'],
      keywords: [
        '위치를 허용해 달라는 화면',
        '허용 버튼이 있는 빈 화면',
        '왜 필요한지 먼저 말하는 안내',
        '권한이 꺼져 있을 때',
      ],
      use: '권한이 없어 못 보여 줄 때. 까닭부터.',
      diff: { 'permission-priming': '막힌 자리에 뜬다', 'locked-state': '허락만 하면 바로 열린다' },
      props: { layout: ['row', 'stack'], state: ['default', 'denied'] },
      labels: { ...layout, denied: '거절한 뒤' },
      parts: { ...base, 까닭: 'reason' },
      slots: { children: 'message', props: ['reason', 'action'] },
      tokens: roles(),
      render: permission,
      stage: () =>
        screen(
          'permission',
          permission({ layout: 'row', state: 'default' }) +
            filled(
              head('주변 현장', '3', headBtn('lock', '권한 다시 끄기')),
              [
                { t: '1공구 현장', m: '0.4km' },
                { t: '2공구 현장', m: '1.2km' },
                { t: '자재 창고', m: '2.0km' },
              ]
                .map((d) => row(d, 'pin'))
                .join(''),
            ),
        ),
    },
    {
      id: 'all-done',
      ko: '모두 완료',
      en: 'All done',
      also: ['다 끝냄 화면', '인박스 제로'],
      keywords: [
        '할 일을 다 끝낸 빈 화면',
        '체크 아이콘과 한마디',
        '남은 일이 없습니다',
        '다 비웠을 때',
      ],
      use: '할 일을 다 끝내 비었을 때.',
      diff: {
        'first-use-empty': '안 한 게 아니라 다 한 것',
        'success-screen': '일 하나가 아니라 목록이 빔',
      },
      props: { layout: ['stack', 'row'] },
      labels: layout,
      parts: { ...base, '끝낸 수': 'note' },
      slots: { children: 'message', props: ['note', 'action'] },
      tokens: roles(),
      render: allDone,
      stage: () =>
        screen(
          'all-done',
          allDone({ layout: 'stack' }) +
            filled(head('오늘 할 일', '0', headBtn('plus', '할 일 더하기'))),
        ),
    },
    {
      id: 'after-delete',
      ko: '지운 뒤 빈 화면',
      en: 'After-delete empty state',
      also: ['삭제 후 빈 화면', '실행 취소 안내'],
      keywords: [
        '다 지우고 난 화면',
        '되돌리기 버튼이 있는 빈 화면',
        '휴지통 아이콘',
        '방금 지운 것을 살리기',
      ],
      use: '지워서 비었을 때. 되돌릴 길을 준다.',
      diff: {
        snackbar: '사라지지 않고 자리에 남는다',
        'first-use-empty': '없던 게 아니라 방금 지운 것',
        'gone-state': '내가 방금 지웠고, 되돌릴 수 있다',
      },
      props: { layout: ['stack', 'row'] },
      labels: layout,
      parts: base,
      slots: { children: 'message', props: ['action'] },
      tokens: roles(),
      render: afterDelete,
      stage: () =>
        screen(
          'after-delete',
          afterDelete({ layout: 'stack' }) +
            filled(head('도면', '1'), row(docs[0]!, 'file', rowBtn('trash', '배치도 지우기'))),
        ),
    },
    {
      id: 'error-state',
      ko: '오류 화면',
      en: 'Error state',
      also: ['에러 화면', '불러오기 실패'],
      keywords: [
        '불러오지 못했을 때 화면',
        '무엇이 잘못됐는지 적힌 안내',
        '다시 시도 버튼',
        '빨간 세모 느낌표',
      ],
      use: '불러오다 실패했을 때.',
      diff: {
        'offline-state': '연결은 되는데 서버 탓',
        'inline-error': '칸 하나가 아니라 화면이 못 뜸',
        'gone-state': '없어진 게 아니라 못 불러옴, 다시 하면 된다',
      },
      props: { layout: ['row', 'stack'], state: ['default', 'retrying'] },
      labels: { ...layout, retrying: '다시 시도 중' },
      parts: { ...base, 까닭: 'cause' },
      slots: { children: 'message', props: ['cause', 'action'] },
      tokens: roles('color/danger', 'font/mono'),
      render: error,
      stage: () =>
        screen(
          'error',
          error({ layout: 'row', state: 'default' }) +
            filled(
              head('도면', '3', headBtn('refresh', '새로 고침')),
              docs.map((d) => row(d)).join(''),
            ),
        ),
    },
    {
      id: 'gone-state',
      ko: '사라진 것 화면',
      en: 'Gone state',
      also: ['더는 없는 것', '삭제된 항목', '만료 화면', '깨진 링크', '404'],
      keywords: [
        '지워져서 볼 수 없는 화면',
        '기간이 끝난 안내',
        '주소가 맞지 않을 때',
        '다른 곳으로 가는 버튼',
      ],
      use: '찾는 것이 더는 없을 때. 다른 곳으로 가는 길을 준다.',
      diff: {
        'error-state': '못 불러온 게 아니라 더는 없음, 다시 해도 같다',
        'after-delete': '방금 내가 지운 게 아니라 이미 없어짐, 되돌리지 않는다',
        'locked-state': '조건을 채워도 열리지 않는다',
        'first-use-empty': '처음부터 없던 게 아니라 있다가 없어짐',
        'no-search-results': '찾아서 없는 게 아니라 가리킨 것이 없어짐',
      },
      props: { reason: ['broken-link', 'deleted', 'ended'], layout: ['stack', 'row'] },
      labels: {
        reason: '사라진 까닭',
        deleted: '지워짐',
        ended: '끝남',
        'broken-link': '주소가 맞지 않음',
        ...layout,
      },
      parts: { ...base, 까닭: 'cause' },
      slots: { children: 'message', props: ['cause', 'action'] },
      tokens: roles(),
      render: gone,
      stage: () =>
        screen(
          'gone',
          gone({ reason: 'broken-link', layout: 'stack' }) +
            filled(
              head('도면', '2', headBtn('link', '옛 주소 다시 열기')),
              [docs[0]!, docs[2]!].map((d) => row(d)).join(''),
            ),
        ),
    },
    {
      id: 'locked-state',
      ko: '잠긴 화면',
      en: 'Locked state',
      also: ['잠금 화면', '조건부 열림'],
      keywords: [
        '자물쇠 아이콘이 있는 화면',
        '아직 못 여는 기능',
        '무엇을 하면 열리는지 적힌 안내',
        '조건을 채우면 열림',
      ],
      use: '조건을 채워야 열릴 때.',
      diff: {
        'permission-request': '조건을 채워야 한다',
        'error-state': '고장이 아니라 일부러 닫아 둠',
        'gone-state': '없어진 게 아니라 조건을 채우면 열린다',
      },
      props: { layout: ['row', 'stack'], state: ['locked', 'unlocked'] },
      labels: { ...layout, locked: '잠김', unlocked: '열림' },
      parts: { ...base, '여는 조건': 'requirement' },
      slots: { children: 'message', props: ['requirement', 'action'] },
      tokens: roles('color/ink-2'),
      render: locked,
      stage: () =>
        screen(
          'locked',
          locked({ layout: 'row', state: 'locked' }) +
            filled(
              head('심사평', '2', headBtn('lock', '다시 잠그기')),
              [
                { t: '배치와 동선', m: '심사 1' },
                { t: '단면 계획', m: '심사 2' },
              ]
                .map((d) => row(d))
                .join(''),
            ),
        ),
    },
  ],
};

/* ---------- behaviour of the samples ---------- */

const action = (e: any) => e.target.closest('.ui-empty-state__action button');
const control = (e: any) => e.target.closest('.demo-empty-head button');
/* swap the view; keep the focus inside the sample when it was there */
const view = (el: El, v: string) => {
  const had = el.contains(document.activeElement);
  el.dataset.view = v;
  if (!had) return;
  const f =
    v === 'filled'
      ? $(
          '.demo-empty-head button:not(:disabled), .demo-empty-filled button, .demo-empty-filled input',
          el,
        )
      : $('.ui-empty-state__action button', el);
  if (f) f.focus();
};
/* the action turns for a moment, then `then` decides what comes next */
const busy = (st: El, label: string, ms: number, then: () => void) => {
  const b = $('.ui-empty-state__action button', st);
  if (b.getAttribute('aria-busy') === 'true') return;
  const was = b.innerHTML;
  b.setAttribute('aria-busy', 'true');
  b.lastChild!.textContent = label;
  st.dataset.state = 'retrying';
  setTimeout(() => {
    b.removeAttribute('aria-busy');
    b.innerHTML = was;
    st.dataset.state = 'default';
    then();
  }, ms);
};

/* gone: the action leads to the list; the head's link opens the old address, which is still gone */
UI.part('empty-gone', (el) => {
  on(el, 'click', (e) => {
    if (action(e)) view(el, 'filled');
    else if (control(e)) view(el, 'empty');
  });
});
/* first use: the action adds the first drawing; the plus adds more; the cross takes one away */
UI.part('empty-first-use', (el) => {
  const list = $('.demo-empty-list', el),
    n = $('.demo-empty-head i', el),
    plus = $('.demo-empty-head button', el);
  const has = (t: string) => $$('.demo-empty-row > span', list).some((s) => s.textContent === t);
  const sync = () => {
    const c = list.children.length;
    n.textContent = c as any;
    plus.disabled = c >= docs.length;
    return c;
  };
  const add = () => {
    const d = docs.find((x) => !has(x.t));
    if (d) list.insertAdjacentHTML('beforeend', row(d, 'file', rowBtn('close', `${d.t} 빼기`)));
    if (sync() >= docs.length && el.contains(document.activeElement))
      $('.demo-empty-row:last-child button', list).focus();
  };
  on(el, 'click', (e) => {
    const x = e.target.closest('.demo-empty-row button');
    if (action(e)) {
      add();
      view(el, 'filled');
    } else if (control(e)) add();
    else if (x) {
      x.closest('li').remove();
      if (!sync()) view(el, 'empty');
      else plus.focus();
    }
  });
});

/* search: what is typed filters the list; no match brings the empty state with the word in it */
UI.part('empty-search', (el) => {
  const input = $('input', el),
    list = $('.demo-empty-list', el),
    word = $('.ui-empty-state__text b', el);
  const sync = () => {
    const q = input.value.trim();
    const hit = docs.filter((d) => d.t.includes(q));
    list.innerHTML = hit.map((d) => row(d)).join('');
    word.textContent = `‘${q}’`;
    el.dataset.view = hit.length ? 'filled' : 'empty';
  };
  on(input, 'input', sync);
  on(el, 'click', (e) => {
    if (action(e)) {
      input.value = '';
      sync();
      input.focus();
    }
  });
  sync();
});

/* filter: the chips are the filters that are on; the action turns them all off */
UI.part('empty-filter', (el) => {
  const chips = $$('.ui-chip', el),
    list = $('.demo-empty-list', el);
  const sync = () => {
    const picked = chips
      .filter((c) => c.getAttribute('aria-pressed') === 'true')
      .map((c) => c.dataset.value);
    const kinds = picked.filter((v) => v !== 'A3');
    const hit = docs.filter(
      (d) =>
        (!kinds.length || kinds.includes(d.kind)) && (!picked.includes('A3') || d.size === 'A3'),
    );
    list.innerHTML = hit.map((d) => row(d)).join('');
    el.dataset.view = hit.length ? 'filled' : 'empty';
  };
  on(el, 'click', (e) => {
    const c = e.target.closest('.ui-chip');
    if (c) c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true'));
    else if (action(e)) {
      chips.forEach((x) => x.setAttribute('aria-pressed', 'false'));
      chips[0]!.focus();
    } else return;
    sync();
  });
  sync();
});

/* offline: the first retry fails, the second gets through; the head button cuts the line again */
UI.part('empty-offline', (el) => {
  const st = $('.ui-offline-state', el),
    text = $('.ui-empty-state__text', st);
  let tries = 0;
  on(el, 'click', (e) => {
    if (action(e))
      busy(st, '연결하는 중', 900, () => {
        if (++tries % 2) {
          st.dataset.state = 'failed';
          text.textContent = said.offline.failed!;
        } else {
          text.textContent = said.offline.default!;
          view(el, 'filled');
        }
      });
    else if (control(e)) {
      st.dataset.state = 'default';
      view(el, 'empty');
    }
  });
});

/* permission: allowing shows what the permission was for; the head button takes it back */
UI.part('empty-permission', (el) => {
  on(el, 'click', (e) => {
    if (action(e)) view(el, 'filled');
    else if (control(e)) view(el, 'empty');
  });
});

/* all done: the action adds a task; ticking the last one brings the empty state back */
UI.part('empty-all-done', (el) => {
  const list = $('.demo-empty-list', el),
    n = $('.demo-empty-head i', el),
    plus = $('.demo-empty-head button', el);
  const tasks = ['패널 교정 보기', '모형 사진 고르기', '제출 서류 확인'];
  let at = 0;
  const left = () => $$('input', list).filter((i) => !i.checked).length;
  const add = () => {
    list.insertAdjacentHTML(
      'beforeend',
      `<li class="demo-empty-row"><label class="ui-checkbox"><input type="checkbox"><span class="ui-checkbox__box"></span><span>${tasks[at++ % tasks.length]}</span></label></li>`,
    );
    n.textContent = left() as any;
    plus.disabled = list.children.length >= tasks.length;
  };
  on(el, 'click', (e) => {
    if (action(e)) {
      add();
      el.dataset.view = 'filled';
      $('input', list).focus();
    } else if (control(e)) {
      add();
      if (plus.disabled) $('.demo-empty-row:last-child input', list).focus();
    }
  });
  on(list, 'change', () => {
    n.textContent = left() as any;
    if (left()) return;
    setTimeout(() => {
      if (left() || !list.children.length) return;
      list.innerHTML = '';
      plus.disabled = false;
      n.textContent = '0';
      view(el, 'empty');
    }, 420);
  });
});

/* after delete: undo brings the drawing back, from the empty state or from the snackbar */
UI.part('empty-after-delete', (el) => {
  let bar: HTMLElement | null = null;
  const restore = () => {
    if (bar) {
      bar.remove();
      bar = null;
    }
    view(el, 'filled');
  };
  on(el, 'click', (e) => {
    if (action(e)) restore();
    else if (e.target.closest('.demo-empty-row button')) {
      view(el, 'empty');
      bar = UI.snackbar('도면 1장을 지웠습니다', {
        action: '되돌리기',
        onAction: () => {
          bar = null;
          restore();
        },
      });
    }
  });
});

/* error: retry loads the list; refreshing the list fails again */
UI.part('empty-error', (el) => {
  const st = $('.ui-error-state', el);
  on(el, 'click', (e) => {
    const r = control(e);
    if (action(e)) busy(st, '불러오는 중', 800, () => view(el, 'filled'));
    else if (r && r.dataset.busy !== 'true') {
      r.dataset.busy = 'true';
      setTimeout(() => {
        delete r.dataset.busy;
        view(el, 'empty');
      }, 500);
    }
  });
});

/* locked: meeting the condition opens the lock, then the content; the head button locks it again */
UI.part('empty-locked', (el) => {
  const st = $('.ui-locked-state', el),
    mark = $('.ui-empty-state__icon', st),
    text = $('.ui-empty-state__text', st);
  const set = (state: string) => {
    st.dataset.state = state;
    mark.innerHTML = icon(state === 'unlocked' ? 'lock-open' : 'lock');
    text.textContent = said.locked[state]!;
  };
  on(el, 'click', (e) => {
    if (action(e)) {
      if (st.dataset.state === 'unlocked') return;
      set('unlocked');
      setTimeout(() => view(el, 'filled'), 520);
    } else if (control(e)) {
      set('locked');
      view(el, 'empty');
    }
  });
});
