/* Topic: 웹 메뉴 (Web navigation). Registry and behaviour; the look is in web-nav.css.
   The top edge of a web site: the main menu bar and what hangs from it. Every sample is the top of a
   small web page (a header, then the start of the page) and works when pressed. The current menu item
   is drawn like the current tab of the desktop tool: ink, weight 600, a strong ink underline. */
import { UI, type Topic, type Props } from '../ui';

const { icon, attrs, $, $$, on } = UI;

const logo = '<a href="#" class="demo-web-nav-logo" aria-label="첫 화면"><i></i>사무소</a>';
const body = (title = '작업', more = '') =>
  `<div class="demo-web-nav-body"><b>${title}</b><span class="demo-lines"></span>${more}</div>`;
const page = (inner: string, extra = '') => `<div class="demo-web-nav-page"${extra}>${inner}</div>`;
const menu = ['소개', '작업', '소식', '문의'];
const links = (names: string[], cur = 1) =>
  names
    .map(
      (t, i) =>
        `<a href="#" class="ui-gnb__item" data-pick${i === cur ? ' aria-current="page"' : ''}>${t}</a>`,
    )
    .join('');

/* gnb: the bar every page of the site carries */
const gnb = (p: Props) =>
  `<header ${attrs('gnb', p)}>${logo}<nav class="ui-gnb__menu" aria-label="주 메뉴" data-ui="pick web-nav-title">${links(menu)}</nav></header>`;

/* mega menu: one item opens a wide panel of grouped links across the page */
const megaCols: [string, string[]][] = [
  ['분류', ['주거', '문화', '업무']],
  ['규모', ['소형', '중대형']],
  ['연도', ['2026', '2025']],
];
const mega = (p: Props, live: boolean) =>
  `<header class="ui-gnb" data-align="right">${logo}<nav class="ui-gnb__menu" aria-label="주 메뉴"><span ${attrs('mega-menu', p)}${live ? ' data-ui="mega-menu"' : ''}><button type="button" class="ui-gnb__item ui-mega-menu__trigger" aria-expanded="${p.state === 'open'}" aria-haspopup="true">작업${icon('chevron-down')}</button><div class="ui-mega-menu__panel"${p.state === 'open' ? '' : ' hidden'}>${megaCols
    .map(
      ([h, xs]) =>
        `<div class="ui-mega-menu__col"><p>${h}</p>${xs.map((x) => `<a href="#">${x}</a>`).join('')}</div>`,
    )
    .join(
      '',
    )}</div></span><a href="#" class="ui-gnb__item">소식</a><a href="#" class="ui-gnb__item">문의</a></nav></header>`;

/* dropdown menu: one item opens a short list of places under it */
const dropdown = (p: Props, live: boolean) =>
  `<header class="ui-gnb" data-align="right">${logo}<nav class="ui-gnb__menu" aria-label="주 메뉴"><a href="#" class="ui-gnb__item">소개</a><span ${attrs('dropdown-menu', p)}${live ? ' data-ui="menu web-nav-go"' : ''}><button type="button" class="ui-gnb__item" aria-haspopup="menu" aria-expanded="${p.state === 'open'}">자료${icon('chevron-down')}</button><span class="ui-float" role="menu"${p.state === 'open' ? ' data-static' : ' hidden'}>${['도면 목록', '보고서', '현장 사진'].map((t) => `<a href="#" class="ui-opt" role="menuitem" tabindex="-1">${t}</a>`).join('')}</span></span><a href="#" class="ui-gnb__item">문의</a></nav></header>`;

/* utility nav: the thin row of small links above the main bar */
const utility = (p: Props) =>
  `<nav ${attrs('utility-nav', p)} aria-label="계정" data-ui="utility-nav"><span data-when="out"${p.signed === 'in' ? ' hidden' : ''}><a href="#" data-login>로그인</a><a href="#">회원가입</a></span><span data-when="in"${p.signed === 'in' ? '' : ' hidden'}><a href="#">내 계정</a><a href="#" data-logout>로그아웃</a></span><a href="#">고객센터</a><a href="#" aria-label="찾기">${icon('search')}</a></nav>`;

/* announcement bar: one line over the whole top of the site */
const announce = (p: Props) =>
  `<div ${attrs('announcement-bar', p)} role="region" aria-label="공지"><p class="ui-announcement-bar__text">연말 휴무 <span>12.29 – 1.2</span>${p['has-action'] === 'true' ? '<a href="#">자세히</a>' : ''}</p><button type="button" class="ui-announcement-bar__close" aria-label="공지 닫기">${icon('close')}</button></div>`;

/* sub navigation: the second row that holds the pages of the current section */
const subs = ['전체', '주거', '문화', '업무'];
const subnav = (p: Props) =>
  `<nav ${attrs('sub-navigation', p)} aria-label="작업 분류" data-ui="pick web-nav-title">${subs.map((t, i) => `<a href="#" class="ui-sub-navigation__item" data-pick${i === 0 ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;

/* language switcher: a globe and the current language; the menu lists each in its own words */
const langs = [
  ['ko', '한국어'],
  ['en', 'English'],
  ['ja', '日本語'],
];
const said = { ko: ['소개', '작업'], en: ['About', 'Work'], ja: ['紹介', '作品'] };
const lang = (p: Props, live: boolean) =>
  `<span ${attrs('language-switcher', p)}${live ? ' data-ui="menu language-switcher"' : ''}><button type="button" class="ui-language-switcher__button" aria-haspopup="menu" aria-expanded="${p.state === 'open'}" aria-label="언어 바꾸기, 지금 한국어">${icon('globe')}${p.label === 'code' ? '<span class="ui-mono">KO</span>' : '<span>한국어</span>'}${icon('chevron-down')}</button><span class="ui-float" role="menu" data-align="end"${p.state === 'open' ? ' data-static' : ' hidden'}>${langs.map(([k, t], i) => `<button type="button" class="ui-opt" role="menuitemradio" tabindex="-1" aria-checked="${i === 0}" data-lang="${k}" lang="${k}">${t}</button>`).join('')}</span></span>`;

/* header CTA: the one action the site wants, at the right end of the bar */
const cta = (p: Props) =>
  `<header class="ui-gnb" data-align="right">${logo}<nav class="ui-gnb__menu" aria-label="주 메뉴">${links(['작업', '문의'], 0)}</nav><span ${attrs('header-cta', p)}>${UI.button({ variant: p.variant, size: 's', label: '상담 신청' })}</span></header>`;

/* mobile menu: the bar shrinks to a menu button; the menu covers the whole screen */
const mobile = (p: Props) =>
  `<div class="demo-web-nav-phone" data-ui="mobile-menu"><header class="demo-web-nav-mhead">${logo}<button type="button" class="demo-web-nav-burger" aria-expanded="${p.state === 'open'}" aria-label="${p.state === 'open' ? '메뉴 닫기' : '메뉴 열기'}">${icon(p.state === 'open' ? 'close' : 'menu')}</button></header>${body('소개')}<nav ${attrs('mobile-menu', p)} aria-label="메뉴"${p.state === 'open' ? '' : ' hidden'}>${menu.map((t, i) => `<a href="#" class="ui-mobile-menu__item"${i === 0 ? ' aria-current="page"' : ''}>${t}${icon('chevron-right')}</a>`).join('')}</nav></div>`;

export const webNav: Topic = {
  id: 'web-nav',
  ko: '웹 메뉴',
  en: 'Web navigation',
  group: 'screens',
  note: '웹사이트 맨 위에서 길을 여는 것',
  items: [
    {
      id: 'gnb',
      ko: 'GNB',
      en: 'Global navigation bar',
      also: ['글로벌 내비게이션', '상단 메뉴', '헤더 메뉴', '메인 메뉴'],
      keywords: [
        '웹사이트 맨 위 메뉴 줄',
        '로고 옆에 메뉴 네 개',
        '어느 쪽에나 있는 위쪽 메뉴',
        '지금 메뉴에 밑줄',
      ],
      use: '사이트의 큰 갈래를 모든 쪽 위에 둘 때.',
      diff: {
        'tab-bar': '앱 아래가 아니라 웹 위',
        'sub-navigation': '사이트 전체의 첫 갈래',
        'top-tabs': '쪽을 옮겨 간다',
      },
      props: { align: ['right', 'center'] },
      labels: { align: '메뉴 자리', right: '오른쪽', center: '가운데' },
      parts: { 로고: 'logo', 메뉴: 'menu', '지금 표시': 'current-indicator' },
      tokens: [
        'color/surface',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/label',
        'space/2',
        'space/3',
        'line/hair',
        'line/strong',
        'motion/fast',
      ],
      wide: true,
      render: (p) => page(gnb(p) + body()),
      stage: (p) => page(gnb(p) + body()),
    },
    {
      id: 'mega-menu',
      ko: '메가 메뉴',
      en: 'Mega menu',
      also: ['메가 드롭다운', '전체 메뉴', '풀다운 메뉴'],
      keywords: [
        '메뉴를 누르면 넓은 판이 펼쳐짐',
        '여러 칸의 링크 묶음',
        '쇼핑몰 카테고리 판',
        '화면 폭만큼 내려오는 메뉴',
      ],
      use: '갈래가 많은 사이트에서 한 번에 펼쳐 보일 때.',
      diff: { 'dropdown-menu': '넓은 판에 여러 묶음', drawer: '옆이 아니라 메뉴 아래로 펼친다' },
      props: { state: ['closed', 'open'] },
      labels: { closed: '닫힘', open: '열림' },
      parts: { '여는 메뉴': 'trigger', 판: 'panel', 묶음: 'column', '묶음 제목': 'column-heading' },
      tokens: [
        'color/surface',
        'color/ink-3',
        'color/line',
        'type/label',
        'type/small',
        'space/1',
        'space/3',
        'space/4',
        'line/hair',
        'shadow/float',
        'motion/fast',
        'motion/ease',
      ],
      wide: true,
      render: (p) => page(mega(p, false) + body()),
      stage: (p) => page(mega(p, true) + body()),
    },
    {
      id: 'dropdown-menu',
      ko: '드롭다운 메뉴',
      en: 'Dropdown menu',
      also: ['드롭다운', '풀다운', '하위 메뉴'],
      keywords: [
        '메뉴에 올리면 아래로 몇 줄',
        '꺾쇠 달린 메뉴',
        '작은 목록이 내려옴',
        '하위 쪽 고르기',
      ],
      use: '한 갈래 아래의 쪽 몇 개를 짧게 보일 때.',
      diff: {
        select: '값을 고르지 않고 쪽을 옮긴다',
        'mega-menu': '짧은 한 줄 목록',
        'export-menu': '할 일이 아니라 갈 곳',
      },
      props: { state: ['closed', 'open'] },
      labels: { closed: '닫힘', open: '열림' },
      parts: { '여는 메뉴': 'trigger', 목록: 'menu', 항목: 'menu-item' },
      slots: { children: 'menu', props: ['trigger'] },
      tokens: ['type/body'],
      wide: true,
      render: (p) =>
        page(dropdown(p, false) + body(), p.state === 'open' ? ' data-open-float' : ''),
      stage: (p) => page(dropdown(p, true) + body('자료'), ' data-open-float'),
    },
    {
      id: 'utility-nav',
      ko: '유틸리티 메뉴',
      en: 'Utility navigation',
      also: ['상단 작은 메뉴', '보조 메뉴', '탑 바'],
      keywords: [
        '맨 위 작은 글씨 링크',
        '로그인 회원가입 고객센터',
        '메인 메뉴 위의 가는 줄',
        '오른쪽 위 계정 링크',
      ],
      use: '계정, 고객센터처럼 곁가지 링크를 둘 때.',
      diff: { gnb: '사이트 갈래가 아니라 곁일', 'announcement-bar': '알림이 아니라 링크 줄' },
      props: { signed: ['out', 'in'] },
      labels: { signed: '로그인', out: '안 함', in: '함' },
      parts: { 링크: 'link', 나눔: 'separator', 찾기: 'search' },
      tokens: [
        'color/ground-2',
        'color/ink',
        'color/ink-3',
        'color/line',
        'type/small',
        'space/1',
        'space/2',
        'radius/s',
        'line/hair',
      ],
      wide: true,
      render: (p) => page(utility(p) + gnb({ align: 'right' }) + body()),
      stage: (p) => page(utility(p) + gnb({ align: 'right' }) + body()),
    },
    {
      id: 'announcement-bar',
      ko: '공지 띠',
      en: 'Announcement bar',
      also: ['띠 배너', '상단 띠 배너', '탑 배너', '알림 바'],
      keywords: [
        '사이트 맨 위 한 줄 공지',
        '휴무 안내 띠',
        '닫을 수 있는 위쪽 띠',
        '전체 폭 얇은 알림',
      ],
      use: '사이트 전체에 걸친 소식을 한 줄로 알릴 때.',
      diff: { banner: '쪽 안이 아니라 사이트 맨 위', 'utility-nav': '링크 줄이 아니라 알림' },
      props: { 'has-action': ['true', 'false'], tone: ['quiet', 'strong'] },
      labels: { 'has-action': '링크', tone: '무게', quiet: '옅게', strong: '진하게' },
      parts: { 글: 'message', 링크: 'link', 닫기: 'dismiss' },
      tokens: [
        'color/ground-2',
        'color/press',
        'color/ink',
        'color/line',
        'color/cta',
        'color/on-cta',
        'type/label',
        'space/2',
        'radius/s',
        'line/hair',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => page(announce(p) + gnb({ align: 'right' }) + body()),
      stage: (p) =>
        page(
          announce(p) +
            gnb({ align: 'right' }) +
            body(
              '작업',
              '<button type="button" class="ui-link demo-web-nav-again" hidden>공지 다시 보기</button>',
            ),
          ' data-ui="web-nav-announce"',
        ),
    },
    {
      id: 'sub-navigation',
      ko: '서브 메뉴',
      en: 'Sub navigation',
      also: ['LNB', '2단 메뉴', '하위 내비게이션', '로컬 내비게이션'],
      keywords: [
        '메인 메뉴 밑의 둘째 줄',
        '한 갈래 안의 작은 메뉴',
        '분류 링크 줄',
        '고른 칸이 회색',
      ],
      use: '지금 갈래 안의 쪽들을 옮겨 다니게 할 때.',
      diff: {
        gnb: '한 갈래 안의 쪽들',
        'top-tabs': '쪽을 옮겨 간다',
        'segmented-control': '보기가 아니라 쪽을 바꾼다',
      },
      props: { align: ['left', 'center'] },
      labels: { align: '자리', left: '왼쪽', center: '가운데' },
      parts: { 항목: 'item', '지금 표시': 'current-indicator' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/line',
        'type/label',
        'space/1',
        'space/2',
        'space/3',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => page(gnb({ align: 'right' }) + subnav(p) + body('전체')),
      stage: (p) => page(gnb({ align: 'right' }) + subnav(p) + body('전체')),
    },
    {
      id: 'language-switcher',
      ko: '언어 선택',
      en: 'Language switcher',
      also: ['언어 바꾸기', '랭귀지 셀렉터', '다국어 메뉴'],
      keywords: ['지구본과 한국어', '오른쪽 위 언어 메뉴', 'KO EN 고르기', '영어로 바꾸기'],
      use: '사이트를 다른 말로 바꿔 보게 할 때.',
      diff: { select: '쪽 전체의 말을 바꾼다', 'dropdown-menu': '갈 곳이 아니라 말을 고른다' },
      props: { label: ['name', 'code'], state: ['closed', 'open'] },
      labels: { label: '표시', name: '이름', code: '두 글자', closed: '닫힘', open: '열림' },
      parts: { 지구본: 'icon', '지금 말': 'current-language', 목록: 'menu' },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'type/body',
        'type/label',
        'space/2',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'motion/fast',
      ],
      wide: true,
      render: (p) =>
        page(
          `<header class="ui-gnb" data-align="right">${logo}<nav class="ui-gnb__menu" aria-label="주 메뉴">${links(said.ko, 1)}</nav>${lang(p, false)}</header>${body()}`,
          p.state === 'open' ? ' data-open-float' : '',
        ),
      stage: (p) =>
        page(
          `<header class="ui-gnb" data-align="right">${logo}<nav class="ui-gnb__menu" aria-label="주 메뉴">${links(said.ko, 1)}</nav>${lang(p, true)}</header>${body()}`,
          ' data-open-float',
        ),
    },
    {
      id: 'header-cta',
      ko: '헤더 CTA',
      en: 'Header CTA',
      also: ['상단 버튼', '헤더 버튼', '신청 버튼'],
      keywords: [
        '메뉴 줄 오른쪽 끝 검은 버튼',
        '상담 신청 단추',
        '늘 보이는 주 버튼',
        '헤더 안 행동 버튼',
      ],
      use: '사이트가 바라는 한 가지 행동을 늘 보일 때.',
      diff: {
        button: '헤더에 늘 붙어 있다',
        'floating-action-button': '떠 있지 않고 메뉴 줄에 있다',
      },
      props: { variant: ['primary', 'secondary'] },
      labels: { primary: '주 버튼', secondary: '테두리' },
      parts: { 버튼: 'button' },
      tokens: ['space/1'],
      wide: true,
      render: (p) => page(cta(p) + body()),
      stage: (p) =>
        page(
          cta(p).replace(
            '<button type="button" class="ui-button"',
            '<button type="button" data-toast="상담 신청 창을 엽니다" class="ui-button"',
          ) + body(),
        ),
    },
    {
      id: 'mobile-menu',
      ko: '모바일 메뉴',
      en: 'Mobile menu',
      also: ['햄버거 메뉴', '전체 화면 메뉴', '모바일 내비게이션'],
      keywords: [
        '줄 세 개를 누르면 화면을 덮는 메뉴',
        '휴대폰 웹 메뉴',
        '큰 글씨 메뉴 목록',
        '엑스로 닫는 전체 메뉴',
      ],
      use: '좁은 화면에서 메뉴를 접어 두었다 펼칠 때.',
      diff: {
        drawer: '옆이 아니라 화면 전체를 덮는다',
        'bottom-sheet': '위에서 덮고 메뉴만 있다',
        hamburger: '아이콘이 아니라 열리는 메뉴',
      },
      props: { state: ['closed', 'open'] },
      labels: { closed: '닫힘', open: '열림' },
      parts: { '메뉴 단추': 'menu-button', 판: 'panel', 항목: 'menu-item' },
      tokens: [
        'color/surface',
        'color/press',
        'color/selected',
        'color/ink-3',
        'type/title',
        'space/1',
        'space/2',
        'size/hit-touch',
        'radius/s',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => mobile(p),
    },
  ],
};

/* sample pages: the title under the bar follows the current item */
UI.part('web-nav-title', (el) =>
  on(el, 'click', (e) => {
    const a = e.target.closest('[data-pick]');
    const pg = el.closest('.demo-web-nav-page');
    if (a && pg) $('.demo-web-nav-body > b', pg).textContent = a.textContent;
  }),
);

/* mega menu: a press (or the pointer resting on it) opens the wide panel; Escape and outside close */
UI.part('mega-menu', (el) => {
  const b = $('.ui-mega-menu__trigger', el),
    panel = $('.ui-mega-menu__panel', el);
  const f = UI.float(b, panel, {
    onOpen: () => (el.dataset.state = 'open'),
    onClose: () => (el.dataset.state = 'closed'),
  });
  let t: number | undefined;
  on(b, 'click', f.toggle);
  on(el, 'pointerenter', (e) => {
    if (e.pointerType === 'mouse') {
      clearTimeout(t);
      t = window.setTimeout(f.open, 150);
    }
  });
  on(el, 'pointerleave', (e) => {
    if (e.pointerType === 'mouse') {
      clearTimeout(t);
      t = window.setTimeout(() => f.close(false), 250);
    }
  });
  on(panel, 'click', (e) => {
    const a = e.target.closest('a');
    if (a) {
      f.close(true);
      $('.demo-web-nav-body > b', el.closest('.demo-web-nav-page')!).textContent =
        '작업 · ' + a.textContent;
    }
  });
});

/* dropdown: a picked place becomes the page title */
UI.part('web-nav-go', (el) =>
  on(el, 'ui-pick', (e) => {
    $('.demo-web-nav-body > b', el.closest('.demo-web-nav-page')!).textContent =
      e.detail.textContent;
  }),
);

/* utility nav: signing in swaps the account links */
UI.part('utility-nav', (el) =>
  on(el, 'click', (e) => {
    const inn = e.target.closest('[data-login]'),
      out = e.target.closest('[data-logout]');
    if (!inn && !out) return;
    $('[data-when="out"]', el).hidden = !!inn;
    $('[data-when="in"]', el).hidden = !out ? false : true;
    el.dataset.signed = inn ? 'in' : 'out';
    $(inn ? '[data-logout]' : '[data-login]', el).focus();
  }),
);

/* announcement: the cross folds the bar away; the page brings it back */
UI.part('web-nav-announce', (el) => {
  const bar = $('.ui-announcement-bar', el),
    again = $('.demo-web-nav-again', el);
  on($('.ui-announcement-bar__close', el), 'click', () => {
    bar.dataset.closed = 'true';
    setTimeout(() => {
      again.hidden = false;
      again.focus();
    }, 240);
  });
  on(again, 'click', () => {
    delete bar.dataset.closed;
    again.hidden = true;
  });
});

/* language: the chosen language rewrites the menu and the button */
UI.part('language-switcher', (el) =>
  on(el, 'ui-pick', (e) => {
    const k = e.detail.dataset.lang,
      b = $('.ui-language-switcher__button', el),
      word = $('span', b);
    word.textContent = el.dataset.label === 'code' ? k.toUpperCase() : e.detail.textContent;
    b.setAttribute('aria-label', `언어 바꾸기, 지금 ${e.detail.textContent}`);
    const items = $$('.ui-gnb__item', el.closest('.ui-gnb')!);
    items.forEach((a, i) => {
      a.textContent = (said as Record<string, string[]>)[k]![i]!;
    });
    el.closest('.demo-web-nav-page')!.setAttribute('lang', k);
  }),
);

/* mobile menu: the menu button opens the full-screen menu and turns into a cross */
UI.part('mobile-menu', (el) => {
  const b = $('.demo-web-nav-burger', el),
    m = $('.ui-mobile-menu', el);
  const set = (open: boolean) => {
    m.hidden = !open;
    m.dataset.state = open ? 'open' : 'closed';
    b.setAttribute('aria-expanded', String(open));
    b.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    b.innerHTML = icon(open ? 'close' : 'menu');
    if (open) $('a', m).focus();
  };
  on(b, 'click', () => set(m.hidden as boolean));
  on(m, 'click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    $$('a', m).forEach((x) => x.toggleAttribute('aria-current', x === a));
    $('.demo-web-nav-body > b', el).textContent = a.textContent;
    set(false);
    b.focus();
  });
  on(el, 'keydown', (e) => {
    if (e.key === 'Escape' && !m.hidden) {
      set(false);
      b.focus();
    }
  });
});
