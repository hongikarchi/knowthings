/* Topic: 웹 첫 화면 (Hero). Registry and behaviour; the look is in web-hero.css.
   The first screen of a web site and its pieces. Every sample is a small web page in a browser frame:
   a bar with three dots and an address, then the page. Pictures are the catalogue's line drawings.
   The site's own look stays the office look: one near-black action, hairlines, no gradients. */
import { UI, type Topic, type Props } from '../ui';

const { icon, attrs, pic, $, $$, on } = UI;

const devices = `<span class="demo-web-hero-devices" role="group" aria-label="화면 폭">${[
  ['desktop', 'monitor', '넓은 화면'],
  ['phone', 'smartphone', '휴대폰'],
]
  .map(
    ([k, g, t], i) =>
      `<button type="button" data-device="${k}" aria-pressed="${i === 0}" aria-label="${t}" title="${t}">${icon(g!)}</button>`,
  )
  .join('')}</span>`;
const browser = (inner: string, o: Props = {}) =>
  `<div class="demo-web-hero-browser"${o.ui ? ` data-ui="${o.ui}"` : ''}${o.attr || ''}><div class="demo-web-hero-chrome" aria-hidden="${o.devices ? 'false' : 'true'}"><i></i><i></i><i></i><span class="demo-web-hero-url"></span>${o.devices ? devices : ''}</div><div class="demo-web-hero-view"${o.scroll ? ' data-scroll tabindex="0"' : ''}>${inner}</div></div>`;
const site =
  '<div class="demo-web-hero-site" aria-hidden="true"><i></i><span></span><span></span><span></span></div>';
const next = `<section class="demo-web-hero-next" aria-label="작업"><b>작업</b><span>${pic('plan')}</span><span>${pic('section')}</span><span>${pic('site')}</span></section>`;

const headlines = ['도시를 읽는 설계', '작게 짓고 오래 쓰는 집', '바다 옆 도서관'];
const headline = (p: Props, text = headlines[0]) => `<h1 ${attrs('headline', p)}>${text}</h1>`;
const sub = '<p class="demo-web-hero-sub">작은 집부터 공공 건축까지</p>';
const pair = (p: Props, live: boolean) =>
  `<div ${attrs('cta-pair', p)}>${UI.button({ variant: 'primary', size: 's', label: '상담 신청' }).replace('<button', live ? '<button data-toast="상담 신청 창을 엽니다"' : '<button')}${UI.button({ size: 's', label: '작업 보기' }).replace('<button', live ? '<button data-go-next' : '<button')}</div>`;

const hero = (p: Props, live: boolean) =>
  `<section ${attrs('hero-section', p)}>${headline({ size: 'm' })}${sub}${pair({ layout: 'row' }, live)}</section>`;

const shots: [string, string][] = [
  ['site', '배치 · 2026'],
  ['plan', '평면 · 2026'],
  ['section', '단면 · 2025'],
];
const keyVisual = (p: Props) =>
  `<figure ${attrs('key-visual', p)}><span class="ui-key-visual__pic">${shots.map(([g], i) => `<span${i ? ' hidden' : ''}>${pic(g)}</span>`).join('')}</span><figcaption><span>${shots[0]![1]}</span><span class="ui-key-visual__count">1 / 3</span></figcaption></figure>`;

const split = (p: Props) =>
  `<section ${attrs('split-hero', p)}><div class="ui-split-hero__text">${headline({ size: 'm' }, '작게 짓고 오래 쓰는 집')}${UI.button({ variant: 'primary', size: 's', label: '작업 보기' })}</div><div class="ui-split-hero__pic">${pic('plan')}</div></section>`;

const bleed = (p: Props) =>
  `<section ${attrs('full-bleed-hero', p)}><span class="ui-full-bleed-hero__pic">${pic('site')}</span><div class="ui-full-bleed-hero__text">${headline({ size: 'm' }, '바다 옆 도서관')}<span>공모 당선 · 2026</span></div></section>`;

const cue = (p: Props) =>
  `<button type="button" ${attrs('scroll-cue', p)} data-go-next aria-label="아래로 내려 보기">${p.style === 'mouse' ? '<i class="ui-scroll-cue__mouse"></i>' : icon('chevron-down')}<span>내려 보기</span></button>`;

/* logo strip: plain marks of the fields a studio works with; no real names */
const marks = [
  ['구조', '<path d="M4 20V8l8-5 8 5v12"/><path d="M4 12h16"/>'],
  ['설비', '<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/>'],
  ['조경', '<path d="M12 21V11"/><path d="M6 13c0-4 3-8 6-8s6 4 6 8-3 5-6 5-6-1-6-5"/>'],
  ['시공', '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>'],
  ['측량', '<path d="M3 20 12 4l9 16z"/>'],
  ['조명', '<circle cx="12" cy="10" r="5"/><path d="M10 19h4"/>'],
  ['음향', '<path d="M4 12h3l3-6v12l-3-6"/><path d="M15 9a4 4 0 0 1 0 6"/>'],
  ['교통', '<path d="M4 8h16M4 16h16"/><circle cx="8" cy="12" r="1.5"/>'],
];
const strip = (p: Props) =>
  `<div ${attrs('logo-strip', p)}><p class="ui-logo-strip__label">함께한 분야</p><div class="ui-logo-strip__window"><div class="ui-logo-strip__row">${marks.map(([t, d]) => `<span class="ui-logo-strip__mark"><svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>${t}</span>`).join('')}</div></div></div>`;

const fold = (p: Props) =>
  `<div class="demo-web-hero-fold" data-ui="web-hero-device" data-device="${p.device}">${browser(`${site}<div class="demo-web-hero-long">${headline({ size: 'm' })}${pair({ layout: 'row' }, false)}<span class="demo-web-hero-longpic">${pic('section')}</span></div>`)}<div ${attrs('fold-line', p)} aria-hidden="true"><span>첫 화면 끝</span></div><span class="demo-web-hero-devices-out" role="group" aria-label="화면 폭">${[
    ['desktop', 'monitor', '넓은 화면'],
    ['phone', 'smartphone', '휴대폰'],
  ]
    .map(
      ([k, g, t]) =>
        `<button type="button" data-device="${k}" aria-pressed="${p.device === k}" aria-label="${t}" title="${t}">${icon(g!)}</button>`,
    )
    .join('')}</span></div>`;

export const webHero: Topic = {
  id: 'web-hero',
  ko: '웹 첫 화면',
  en: 'Hero',
  group: 'screens',
  note: '사이트에 들어오자마자 보이는 첫 화면',
  items: [
    {
      id: 'hero-section',
      ko: '히어로 섹션',
      en: 'Hero section',
      also: ['히어로', '메인 비주얼 영역', '첫 화면', '랜딩 상단'],
      keywords: [
        '들어오자마자 보이는 큰 제목 칸',
        '큰 글과 버튼 두 개',
        '사이트 첫 화면',
        '스크롤 전 맨 위',
      ],
      use: '사이트가 무엇인지 첫 화면에서 말할 때.',
      diff: {
        'split-hero': '글과 그림을 나누지 않는다',
        'full-bleed-hero': '그림 없이 글이 주인공',
      },
      props: { align: ['center', 'left'] },
      labels: { align: '글 정렬', center: '가운데', left: '왼쪽' },
      parts: { 제목: 'headline', 부제: 'subhead', '버튼 둘': 'cta-pair' },
      tokens: ['space/1', 'space/3'],
      wide: true,
      render: (p) => browser(site + hero(p, false)),
      stage: (p) => browser(site + hero(p, true) + next, { scroll: true, ui: 'web-hero-next' }),
    },
    {
      id: 'headline',
      ko: '헤드라인',
      en: 'Headline',
      also: ['메인 카피', '대제목', '타이틀'],
      keywords: ['첫 화면의 가장 큰 글', '한 줄로 말하는 제목', '굵고 큰 문장', '카피 한 줄'],
      use: '무엇을 하는 곳인지 한 문장으로 말할 때.',
      diff: { 'hero-section': '첫 화면 속 큰 글 한 줄', 'type-hierarchy': '쪽의 맨 위 한 단계' },
      props: { size: ['l', 'm'] },
      labels: { l: '크게', m: '보통' },
      parts: { 글: 'text' },
      tokens: ['type/display', 'type/title', 'motion/slow', 'motion/ease'],
      wide: true,
      render: (p) => headline(p),
      stage: () =>
        browser(
          `${site}<section class="ui-hero-section" data-align="left" data-ui="web-hero-headline">${headline({ size: 'l' })}${sub}<button type="button" class="ui-button demo-web-hero-swap" data-size="s" data-icon="only" aria-label="다른 문장" title="다른 문장">${icon('refresh')}</button></section>`,
        ),
    },
    {
      id: 'cta-pair',
      ko: 'CTA 버튼 쌍',
      en: 'CTA pair',
      also: ['주 버튼과 보조 버튼', '버튼 두 개', '행동 유도 버튼'],
      keywords: [
        '검은 버튼과 흰 버튼 나란히',
        '신청과 둘러보기',
        '제목 밑 버튼 두 개',
        '큰 행동 하나 작은 행동 하나',
      ],
      use: '첫 화면에서 할 일 하나와 둘러보기를 줄 때.',
      diff: { button: '무게가 다른 두 개가 짝', 'header-cta': '머리줄이 아니라 첫 화면 안' },
      props: { layout: ['row', 'stack'] },
      labels: { row: '나란히', stack: '위아래' },
      parts: { '주 버튼': 'primary', '보조 버튼': 'secondary' },
      tokens: ['space/1', 'space/2'],
      render: (p) => pair(p, false),
      stage: (p) =>
        browser(
          `${site}<section class="ui-hero-section" data-align="center">${headline({ size: 'm' }, '작게 짓고 오래 쓰는 집')}${pair(p, true)}</section>${next}`,
          { scroll: true, ui: 'web-hero-next' },
        ),
    },
    {
      id: 'key-visual',
      ko: '키 비주얼',
      en: 'Key visual',
      also: ['메인 이미지', '대표 이미지', 'KV'],
      keywords: [
        '첫 화면을 채운 큰 사진 한 장',
        '대표 그림',
        '넘기면 바뀌는 큰 그림',
        '사진 아래 작은 설명',
      ],
      use: '한 장의 그림으로 사이트의 얼굴을 보일 때.',
      diff: { 'full-bleed-hero': '그림만, 글은 곁에', carousel: '한 장이 주인공' },
      props: { ratio: ['wide', 'tall'] },
      labels: { ratio: '비율', wide: '가로', tall: '세로' },
      parts: { 그림: 'image', 설명: 'caption', 차례: 'counter' },
      tokens: [
        'color/ink-3',
        'color/line',
        'type/small',
        'space/2',
        'radius/s',
        'line/hair',
        'motion/slow',
      ],
      wide: true,
      render: (p) => browser(site + keyVisual(p)),
      stage: (p) => browser(site + keyVisual(p), { ui: 'web-hero-kv' }),
    },
    {
      id: 'split-hero',
      ko: '분할 히어로',
      en: 'Split hero',
      also: ['반반 히어로', '좌우 분할 첫 화면'],
      keywords: [
        '왼쪽 글 오른쪽 그림',
        '반으로 나눈 첫 화면',
        '좁아지면 위아래로',
        '글과 사진 나란히',
      ],
      use: '글과 그림을 같은 무게로 나란히 둘 때.',
      diff: { 'hero-section': '글과 그림을 반씩', 'split-view': '쪽이 아니라 첫 화면 한 칸' },
      props: { side: ['right', 'left'] },
      labels: { side: '그림 자리', right: '오른쪽', left: '왼쪽' },
      parts: { 글: 'text', 그림: 'image' },
      tokens: ['color/line', 'space/2', 'space/3', 'radius/s', 'line/hair'],
      wide: true,
      render: (p) => browser(site + split(p)),
      stage: (p) => browser(site + split(p), { devices: true, ui: 'web-hero-device' }),
    },
    {
      id: 'full-bleed-hero',
      ko: '풀블리드 히어로',
      en: 'Full-bleed hero',
      also: ['전체 폭 이미지', '꽉 찬 첫 화면', '풀스크린 히어로'],
      keywords: [
        '가장자리까지 꽉 찬 사진',
        '사진 위에 제목',
        '여백 없는 큰 그림',
        '화면 끝까지 닿는 사진',
      ],
      use: '사진 한 장으로 분위기를 압도하게 보일 때.',
      diff: { 'key-visual': '가장자리까지 닿고 글이 위에', 'hero-section': '그림이 화면 전체' },
      props: { bleed: ['full', 'contained'] },
      labels: { bleed: '폭', full: '끝까지', contained: '여백 안' },
      parts: { 그림: 'image', '글 판': 'text-panel' },
      tokens: [
        'color/surface',
        'color/ink-3',
        'color/line',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => browser(site + bleed(p)),
      stage: (p) =>
        browser(
          site +
            bleed(p).replace('<section', '<section data-ui="web-hero-bleed"') +
            '<button type="button" class="demo-web-hero-tag" data-bleed-toggle>가장자리까지</button>',
        ),
    },
    {
      id: 'scroll-cue',
      ko: '스크롤 유도',
      en: 'Scroll cue',
      also: ['스크롤 다운 표시', '아래 화살표', '스크롤 힌트'],
      keywords: ['첫 화면 아래 꺾쇠', '내려 보라는 표시', '살짝 튀는 화살표', '마우스 모양 표시'],
      use: '첫 화면 아래에 더 있음을 알릴 때.',
      diff: { 'back-to-top': '아래로 내려가게 한다', 'fold-line': '보이는 표시, 선이 아니다' },
      props: { style: ['arrow', 'mouse'] },
      labels: { arrow: '꺾쇠', mouse: '마우스' },
      parts: { 표시: 'icon', 글: 'label' },
      tokens: [
        'color/ink',
        'color/ink-3',
        'type/small',
        'space/2',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => cue(p),
      stage: (p) =>
        browser(
          `${site}<section class="ui-hero-section" data-align="center" data-demo-motion>${headline({ size: 'm' }, '바다 옆 도서관')}${cue(p)}</section>${next}`,
          { scroll: true, ui: 'web-hero-next' },
        ),
    },
    {
      id: 'logo-strip',
      ko: '로고 띠',
      en: 'Logo strip',
      also: ['로고 월', '고객사 로고', '파트너 로고'],
      keywords: [
        '회색 로고가 한 줄로',
        '함께한 곳 표시',
        '첫 화면 아래 로고 줄',
        '옆으로 넘어가는 로고',
      ],
      use: '함께한 곳을 조용히 한 줄로 보일 때.',
      diff: { carousel: '설명 없이 표지만 늘어선다', 'social-proof': '말 대신 표지로 믿음을 준다' },
      props: { tone: ['quiet', 'ink'] },
      labels: { tone: '색', quiet: '회색', ink: '진하게' },
      parts: { 제목: 'label', 표지: 'mark' },
      tokens: [
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'radius/s',
        'line/hair',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) =>
        browser(
          `${site}<div class="demo-web-hero-end">${headline({ size: 'm' }, '도시를 읽는 설계')}</div>${strip(p)}`,
        ),
      stage: (p) =>
        browser(
          `${site}<div class="demo-web-hero-end">${headline({ size: 'm' }, '도시를 읽는 설계')}</div>${strip(p).replace('class="ui-logo-strip__window"', 'class="ui-logo-strip__window" role="button" tabindex="0" aria-label="다음 표지" data-ui="web-hero-strip"')}`,
        ),
    },
    {
      id: 'fold-line',
      ko: '폴드 라인',
      en: 'Fold line',
      also: ['첫 화면 경계', '스크롤 없이 보이는 선', 'Above the fold'],
      keywords: [
        '스크롤하기 전 보이는 데까지',
        '첫 화면 끝 점선',
        '휴대폰에서 버튼이 잘림',
        '화면 아래 경계',
      ],
      use: '첫 화면에 꼭 보일 것을 정할 때.',
      diff: {
        'scroll-cue': '화면에 그리지 않는 설계 기준선',
        breakpoints: '폭이 아니라 높이의 경계',
      },
      props: { device: ['desktop', 'phone'] },
      labels: { device: '화면', desktop: '넓은 화면', phone: '휴대폰' },
      parts: { 선: 'line', 이름: 'label' },
      tokens: [
        'color/ground',
        'color/surface',
        'color/ink-2',
        'color/ink-3',
        'type/small',
        'radius/s',
        'line/hair',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => fold(p),
    },
  ],
};

/* sample: a button marked data-go-next scrolls the page to the next section */
UI.part('web-hero-next', (el) =>
  on(el, 'click', (e) => {
    if (!e.target.closest('[data-go-next]')) return;
    const view = $('.demo-web-hero-view', el),
      to = $('.demo-web-hero-next', el);
    view.scrollTo({ top: to.offsetTop - view.offsetTop, behavior: 'smooth' });
    el.dataset.scrolled = 'true';
  }),
);

/* sample: the headline swaps for another sentence, fading through */
UI.part('web-hero-headline', (el) => {
  let k = 0;
  on($('.ui-button', el), 'click', () => {
    const h = $('.ui-headline', el);
    h.classList.remove('is-new');
    void h.offsetWidth;
    h.textContent = headlines[++k % headlines.length]!;
    h.classList.add('is-new');
  });
});

/* sample: the key visual turns to the next picture */
UI.part('web-hero-kv', (el) => {
  let k = 0;
  on($('.ui-key-visual', el), 'click', () => {
    const ps = $$('.ui-key-visual__pic > span', el);
    k = (k + 1) % ps.length;
    ps.forEach((s, i) => {
      s.hidden = i !== k;
    });
    $('figcaption > span', el).textContent = shots[k]![1];
    $('.ui-key-visual__count', el).textContent = `${k + 1} / ${ps.length}`;
  });
  $('.ui-key-visual', el).setAttribute('role', 'button');
  $('.ui-key-visual', el).tabIndex = 0;
  $('.ui-key-visual', el).setAttribute('aria-label', '다음 그림');
  on($('.ui-key-visual', el), 'keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.currentTarget.click();
    }
  });
});

/* the frame's width buttons: a phone width shows how the page folds */
UI.part('web-hero-device', (el) =>
  on(el, 'click', (e) => {
    const b = e.target.closest('[data-device]');
    if (!b || b === el) return;
    $$('[data-device]', el)
      .filter((x) => x.tagName === 'BUTTON')
      .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    el.dataset.device = b.dataset.device;
    const fl = $('.ui-fold-line', el);
    if (fl) fl.dataset.device = b.dataset.device;
  }),
);

/* sample: the picture goes out to the edges and back in */
UI.part('web-hero-bleed', (el) => {
  const tag = el.parentElement!.querySelector('[data-bleed-toggle]')!;
  const flip = () => {
    const full = el.dataset.bleed !== 'full';
    el.dataset.bleed = full ? 'full' : 'contained';
    tag.textContent = full ? '가장자리까지' : '여백 안';
  };
  on(el, 'click', flip);
  on(tag, 'click', flip);
});

/* sample: the strip slides on to the next marks */
UI.part('web-hero-strip', (el) => {
  const go = () => el.toggleAttribute('data-moved');
  on(el, 'click', go);
  on(el, 'keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      go();
    }
  });
});
