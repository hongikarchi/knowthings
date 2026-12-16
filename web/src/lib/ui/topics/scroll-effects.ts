/* Topic: 스크롤 효과 (Scroll effects). Registry and behaviour; the look is in scroll-effects.css.
   What a page does while it is scrolled. Every sample is a small frame that really scrolls (wheel,
   drag of the scroll bar, or the keyboard once it has focus); what moves follows the scroll and
   goes back when scrolled back. Nothing moves on its own. */
import { UI, type Topic, type El } from '../ui';

const { icon, pic, $, $$, on } = UI;

const hint = `<span class="demo-sc__hint">${icon('arrow-down')}내려 보세요</span>`;
/* a scrollable frame; tabindex lets the keyboard scroll it */
const frame = (id: string, label: string, inner: string, axis = 'y') =>
  `<div class="demo-sc" data-axis="${axis}" data-ui="scroll-effects-${id}" tabindex="0" role="region" aria-label="${label}, 스크롤해 보기" data-demo-motion>${inner}</div>`;
const rows = (list: [string, string][]) =>
  list.map(([t, m]) => `<li><span>${t}</span><span class="ui-mono">${m}</span></li>`).join('');
const sheets: [string, string][] = [
  ['배치도', 'A-001'],
  ['1층 평면도', 'A-101'],
  ['2층 평면도', 'A-102'],
  ['지붕 평면도', 'A-104'],
  ['종단면도', 'A-201'],
  ['횡단면도', 'A-202'],
  ['정면도', 'A-301'],
  ['배면도', 'A-302'],
  ['상세도', 'A-401'],
];
/* parallax: the speed of the back layer against the scroll (the front moves at 1) */
const BACK = 0.5;
const progress = (el: El) => {
  const m = el.scrollHeight - el.clientHeight;
  return m > 0 ? el.scrollTop / m : 0;
};

export const scrollEffects: Topic = {
  id: 'scroll-effects',
  ko: '스크롤 효과',
  en: 'Scroll effects',
  group: 'terms',
  kind: 'term',
  note: '화면을 내릴 때 일어나는 일을 부르는 말',
  items: [
    {
      id: 'parallax',
      ko: '패럴랙스',
      en: 'Parallax',
      also: ['시차 스크롤', '패럴랙스 스크롤'],
      keywords: [
        '뒤 그림이 천천히 움직임',
        '깊이감 나는 스크롤',
        '앞뒤 속도가 다름',
        '배경이 늦게 따라옴',
      ],
      use: '첫 화면 그림에 깊이를 줄 때.',
      diff: { 'scroll-scrub': '속도만 다르고 장면은 같다' },
      tokens: [],
      spec: [
        ['앞 글 속도', '1×'],
        ['뒤 그림 속도', `${BACK}×`],
      ],
      wide: true,
      stage: () =>
        frame(
          'parallax',
          '패럴랙스',
          `<div class="ui-parallax"><div class="ui-parallax__back">${pic('site')}</div><div class="ui-parallax__front"><b>대지 둘러보기</b>${hint}</div><i class="demo-lines"></i><i class="demo-lines"></i></div>`,
        ),
    },
    {
      id: 'sticky-element',
      ko: '스티키',
      en: 'Sticky element',
      also: ['고정 헤더', '스티키 헤더', 'position sticky'],
      keywords: [
        '내리다가 위에 붙음',
        '따라오는 머리줄',
        '붙어서 남아 있음',
        '묶음 이름이 위에 걸림',
      ],
      use: '내려도 지금 묶음 이름을 위에 남길 때.',
      diff: { 'shrinking-header': '크기는 그대로 붙어만 있다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'sticky',
          '스티키',
          `<div class="ui-sticky-element">${(
            [
              ['평면', sheets.slice(1, 4)],
              ['단면', sheets.slice(4, 6)],
              ['입면', sheets.slice(6, 9)],
            ] as [string, [string, string][]][]
          )
            .map(
              ([h, l]) =>
                `<section><h4 class="ui-sticky-element__head">${h}<span class="ui-mono">${l.length}</span></h4><ul class="demo-sc__rows">${rows(l)}</ul></section>`,
            )
            .join('')}</div>`,
        ),
    },
    {
      id: 'scroll-reveal',
      ko: '스크롤 리빌',
      en: 'Scroll reveal',
      also: ['스크롤 등장', '나타나기 효과'],
      keywords: [
        '내리면 나타남',
        '화면에 들어올 때 등장',
        '스크롤하면 떠오름',
        '하나씩 올라오는 카드',
      ],
      use: '내려가며 만나는 묶음을 하나씩 들일 때.',
      diff: { 'scroll-scrub': '들어올 때 한 번 움직인다', 'word-stagger': '스크롤로 시작한다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'reveal',
          '스크롤 리빌',
          `<div class="ui-scroll-reveal"><p class="ui-scroll-reveal__intro"><b>이번 주 한 일</b>${hint}</p>${[
            ['plan', '평면 고침', '벽 두께 200'],
            ['section', '단면 그림', '층고 3.6m'],
            ['site', '배치 확정', '이격 3m'],
            ['plan', '모형 사진', '12장'],
          ]
            .map(
              ([g, t, m]) =>
                `<div class="ui-scroll-reveal__item" data-in="false"><span>${pic(g)}</span><b>${t}</b><span class="ui-mono">${m}</span></div>`,
            )
            .join('')}</div>`,
        ),
    },
    {
      id: 'scroll-snap',
      ko: '스크롤 스냅',
      en: 'Scroll snap',
      also: ['스냅 스크롤', '자석 스크롤'],
      keywords: ['한 장씩 딱 멈춤', '넘기면 자리에 붙음', '반쯤 걸치지 않음', '옆으로 넘기는 카드'],
      use: '한 장씩 넘겨 보게 할 때.',
      diff: { carousel: '스크롤만으로 자리에 붙는다', 'horizontal-scroll': '손으로 옆으로 넘긴다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'snap',
          '스크롤 스냅',
          `<div class="ui-scroll-snap">${[
            ['plan', '1층 평면도'],
            ['section', '종단면도'],
            ['site', '배치도'],
            ['plan', '2층 평면도'],
          ]
            .map(
              ([g, t], i) =>
                `<figure class="ui-scroll-snap__card">${pic(g)}<figcaption>${t}<span class="ui-mono">${i + 1} / 4</span></figcaption></figure>`,
            )
            .join('')}</div>`,
          'x',
        ),
    },
    {
      id: 'scrollytelling',
      ko: '스크롤리텔링',
      en: 'Scrollytelling',
      also: ['스크롤 스토리텔링'],
      keywords: [
        '내리면 이야기가 진행됨',
        '그림은 고정되고 글이 바뀜',
        '스크롤로 넘기는 설명',
        '단계마다 그림이 바뀜',
      ],
      use: '글을 내리며 한 그림을 차례로 설명할 때.',
      diff: {
        'scroll-reveal': '그림은 남고 글이 지나간다',
        'scroll-scrub': '단계마다 장면이 바뀐다',
      },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'story',
          '스크롤리텔링',
          `<div class="ui-scrollytelling"><div class="ui-scrollytelling__figure"><span data-pic="0" data-on="true">${pic('site')}</span><span data-pic="1">${pic('plan')}</span><span data-pic="2">${pic('section')}</span><span class="ui-scrollytelling__step ui-mono">1 / 3</span></div><ol class="ui-scrollytelling__text">${[
            ['대지', '남쪽으로 열린 땅입니다.'],
            ['평면', '거실을 남쪽에 두었습니다.'],
            ['단면', '천장을 한 층 높였습니다.'],
          ]
            .map(
              ([t, s], i) =>
                `<li data-step="${i}"${i === 0 ? ' data-on="true"' : ''}><b>${t}</b><span>${s}</span></li>`,
            )
            .join('')}</ol></div>`,
        ),
    },
    {
      id: 'horizontal-scroll',
      ko: '가로 스크롤',
      en: 'Horizontal scroll',
      also: ['가로 스크롤 구간', '스크롤 잭킹'],
      keywords: [
        '옆으로 넘어가는 구역',
        '세로로 내리는데 가로로 감',
        '옆으로 흐르는 카드',
        '멈춘 판이 옆으로 밀림',
      ],
      use: '내리는 동안 한 줄을 옆으로 지나가게 할 때.',
      diff: { 'scroll-snap': '세로로 내리면 옆으로 간다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'horiz',
          '가로 스크롤',
          `<div class="ui-horizontal-scroll"><div class="ui-horizontal-scroll__pin"><b>진행 순서${hint}</b><div class="ui-horizontal-scroll__track">${['대지 조사', '계획안', '중간 보고', '모형', '제출'].map((t, i) => `<span><span class="ui-mono">${String(i + 1).padStart(2, '0')}</span>${t}</span>`).join('')}</div></div></div>`,
        ),
    },
    {
      id: 'shrinking-header',
      ko: '줄어드는 헤더',
      en: 'Shrinking header',
      also: ['접히는 헤더', '컨덴싱 헤더', '큰 제목 헤더'],
      keywords: ['내리면 머리가 작아짐', '큰 제목이 작은 띠로', '접히는 상단', '제목이 위로 숨음'],
      use: '큰 제목을 내리면 작은 띠로 줄일 때.',
      diff: { 'sticky-element': '붙으면서 작아진다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'shrink',
          '줄어드는 헤더',
          `<div class="ui-shrinking-header" data-small="false"><header class="ui-shrinking-header__bar"><b>도면</b><span class="ui-mono">9장</span></header><ul class="demo-sc__rows">${rows(sheets)}</ul></div>`,
        ),
    },
    {
      id: 'back-to-top',
      ko: '맨 위로 버튼',
      en: 'Back to top',
      also: ['탑 버튼', '위로 가기'],
      keywords: [
        '위로 가는 화살표 단추',
        '한 번에 맨 위로',
        '오른쪽 아래 화살표',
        '내려가면 나타나는 단추',
      ],
      use: '긴 목록에서 맨 위로 한 번에 돌아갈 때.',
      diff: { 'scroll-progress': '진행이 아니라 되돌아가기' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'top',
          '맨 위로 버튼',
          `<div class="ui-back-to-top"><ul class="demo-sc__rows">${rows(sheets.concat(sheets.slice(0, 3).map(([t, m]): [string, string] => [t + ' (이전 판)', m])))}</ul><button type="button" class="ui-back-to-top__button" aria-label="맨 위로" hidden>${icon('arrow-up')}</button></div>`,
        ),
    },
    {
      id: 'scroll-scrub',
      ko: '스크롤 스크럽',
      en: 'Scroll scrubbing',
      also: ['스크럽', '스크롤 연동 애니메이션'],
      keywords: [
        '스크롤이 재생 막대가 됨',
        '내리는 만큼 움직임',
        '올리면 되감김',
        '건물이 층층이 올라감',
      ],
      use: '내리는 만큼 장면이 진행되게 할 때.',
      diff: { parallax: '장면 자체가 진행된다', 'scroll-reveal': '멈추면 그 자리에서 멈춘다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'scrub',
          '스크롤 스크럽',
          `<div class="ui-scroll-scrub" style="--_p:0"><div class="ui-scroll-scrub__pin"><svg class="ui-scroll-scrub__draw" viewBox="0 0 120 56" aria-hidden="true"><path class="ui-scroll-scrub__ground" d="M0 52h120"/><rect class="ui-scroll-scrub__ghost" x="34" y="6" width="52" height="45"/>${[0, 1, 2, 3, 4].map((i) => `<rect class="ui-scroll-scrub__floor" style="--_f:${i}" x="34" y="${42 - i * 9}" width="52" height="9"/>`).join('')}</svg><span class="ui-scroll-scrub__read"><span class="ui-mono">0%</span><span>0층</span></span>${hint}</div></div>`,
        ),
    },
  ],
};

/* parallax: the back layer is moved down by part of the scroll (BACK), so it travels slower */
UI.part('scroll-effects-parallax', (el) => {
  const back = $('.ui-parallax__back', el);
  on(
    el,
    'scroll',
    () => {
      back.style.transform = `translateY(${el.scrollTop * BACK}px)`;
    },
    { passive: true },
  );
});

UI.part('scroll-effects-sticky', () => {});

/* scroll reveal: an item rises in when it comes into the frame, and goes back out above or below */
UI.part('scroll-effects-reveal', (el) => {
  const io = new IntersectionObserver(
    (list) =>
      list.forEach((e) => {
        (e.target as El).dataset.in = String(e.isIntersecting);
      }),
    { root: el, threshold: 0.35 },
  );
  $$('.ui-scroll-reveal__item', el).forEach((x) => io.observe(x));
});

/* scroll snap: the count follows the card that snapped */
UI.part('scroll-effects-snap', (el) => {
  const cards = $$('.ui-scroll-snap__card', el);
  on(
    el,
    'scroll',
    () => {
      const i = Math.round(
        el.scrollLeft / Math.max(1, cards[0]!.getBoundingClientRect().width + 0),
      );
      el.dataset.at = String(Math.min(cards.length - 1, i));
    },
    { passive: true },
  );
});

/* scrollytelling: the step nearest the middle of the frame chooses the picture */
UI.part('scroll-effects-story', (el) => {
  const steps = $$('[data-step]', el),
    pics = $$('[data-pic]', el),
    say = $('.ui-scrollytelling__step', el);
  on(
    el,
    'scroll',
    () => {
      const mid = el.getBoundingClientRect().top + el.clientHeight / 2;
      let at = 0;
      steps.forEach((s, i) => {
        if (s.getBoundingClientRect().top < mid) at = i;
      });
      steps.forEach((s, i) => (i === at ? (s.dataset.on = 'true') : s.removeAttribute('data-on')));
      pics.forEach((x, i) => (i === at ? (x.dataset.on = 'true') : x.removeAttribute('data-on')));
      say.textContent = `${at + 1} / ${steps.length}`;
    },
    { passive: true },
  );
});

/* horizontal scroll: while the pinned panel holds, the vertical scroll moves the track sideways */
UI.part('scroll-effects-horiz', (el) => {
  const track = $('.ui-horizontal-scroll__track', el);
  on(
    el,
    'scroll',
    () => {
      const room = track.scrollWidth - track.parentElement!.clientWidth;
      track.style.transform = `translateX(${-progress(el) * Math.max(0, room)}px)`;
    },
    { passive: true },
  );
});

/* shrinking header: past the first few pixels the header takes its small form */
UI.part('scroll-effects-shrink', (el) => {
  const box = $('.ui-shrinking-header', el);
  on(
    el,
    'scroll',
    () => {
      box.dataset.small = String(el.scrollTop > 6);
    },
    { passive: true },
  );
});

/* back to top: shows after a screen's worth of scrolling; a press goes back smoothly */
UI.part('scroll-effects-top', (el) => {
  const b = $('.ui-back-to-top__button', el);
  on(
    el,
    'scroll',
    () => {
      b.hidden = el.scrollTop < el.clientHeight * 0.6;
    },
    { passive: true },
  );
  on(b, 'click', () => {
    el.scrollTo({ top: 0, behavior: 'smooth' });
    el.focus({ preventScroll: true });
  });
});

/* scroll scrub: the scroll position is the play head; the floors rise and fall with it */
UI.part('scroll-effects-scrub', (el) => {
  const box = $('.ui-scroll-scrub', el),
    read = $('.ui-scroll-scrub__read', el);
  on(
    el,
    'scroll',
    () => {
      const p = progress(el);
      box.style.setProperty('--_p', p.toFixed(3));
      read.innerHTML = `<span class="ui-mono">${Math.round(p * 100)}%</span><span>${Math.min(5, Math.floor(p * 5.999))}층</span>`;
    },
    { passive: true },
  );
});
