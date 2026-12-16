/* Topic: 글자 움직임 (Type motion). Registry and behaviour; the look is in type-motion.css.
   Ways text arrives or changes on screen. Each sample is one framed line of text that shows its end
   state at rest and plays the movement once when pressed (press again to replay). Nothing loops
   forever: the marquee runs two passes per press and stops; a caret blinks three times and rests. */
import { UI, type Topic, type El } from '../ui';

const { icon, $, $$, on } = UI;

const again = `<span class="demo-tm__again" aria-hidden="true">${icon('rotate-ccw')}</span>`;
/* the frame every sample sits in: a button that replays the movement */
const frame = (id: string, label: string, inner: string, extra = '') =>
  `<button type="button" class="demo-tm" data-ui="type-motion" data-for="${id}" data-demo-motion aria-label="${label}, 다시 보기"${extra}>${inner}${again}</button>`;
const words = (text: string, cls: string) =>
  text
    .split(' ')
    .map((w, i) => `<span class="${cls}" style="--_i:${i}">${w}</span>`)
    .join(' ');

const marqueeText = '12월 12일 제출 마감 · 모형 반입은 11일까지 · 회의는 목요일 10시 · ';
const digits = (n: number) =>
  String(n)
    .padStart(4, '0')
    .split('')
    .map(
      (d) =>
        `<span class="ui-rolling-number__digit"><span class="ui-rolling-number__reel" style="--_d:${d}">${'0123456789'
          .split('')
          .map((x) => `<i>${x}</i>`)
          .join('')}</span></span>`,
    )
    .join('');

export const typeMotion: Topic = {
  id: 'type-motion',
  ko: '글자 움직임',
  en: 'Type motion',
  group: 'terms',
  kind: 'term',
  note: '글자가 나타나거나 바뀌는 움직임을 부르는 말',
  items: [
    {
      id: 'typewriter',
      ko: '타자기 효과',
      en: 'Typewriter',
      also: ['타이핑 효과', '타이프라이터'],
      keywords: ['한 글자씩 찍힘', '깜박이는 커서', '타이핑되는 글', '글이 써지는 중'],
      use: '글이 지금 쓰이는 중임을 보일 때.',
      diff: {
        'word-stagger': '단어가 아니라 한 글자씩',
        'text-scramble': '뒤섞이지 않고 차례로 찍힌다',
      },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'typewriter',
          '타자기 효과',
          `<span class="ui-typewriter"><span class="ui-typewriter__text">도면을 정리하고 있습니다</span><i class="ui-typewriter__caret"></i></span>`,
        ),
    },
    {
      id: 'word-stagger',
      ko: '단어 순차 등장',
      en: 'Word stagger',
      also: ['스태거', '순차 등장'],
      keywords: [
        '단어가 하나씩 올라옴',
        '낱말이 차례로 나타남',
        '제목이 줄줄이 등장',
        '조금씩 늦게 따라옴',
      ],
      use: '제목을 단어 차례로 읽히게 띄울 때.',
      diff: {
        typewriter: '글자가 아니라 단어씩, 떠오르며',
        'mask-reveal': '틈 없이 제자리에서 떠오른다',
      },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'word-stagger',
          '단어 순차 등장',
          `<span class="ui-word-stagger">${words('모형 사진을 한곳에 모았습니다', 'ui-word-stagger__w')}</span>`,
        ),
    },
    {
      id: 'count-up',
      ko: '카운트 업',
      en: 'Count up',
      also: ['숫자 세기', '카운터 애니메이션'],
      keywords: ['숫자가 0부터 올라감', '숫자가 빠르게 불어남', '통계 숫자 세기', '실적 숫자'],
      use: '큰 수를 처음 보일 때 세어 올리며.',
      diff: { 'rolling-number': '0부터 끝까지 세어 오른다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'count-up',
          '카운트 업',
          `<span class="ui-count-up"><span class="ui-count-up__n ui-mono" data-to="1284">1,284</span><span class="ui-count-up__label">올린 도면</span></span>`,
        ),
    },
    {
      id: 'marquee',
      ko: '마키',
      en: 'Marquee',
      also: ['흐르는 글', '티커', '전광판 글'],
      keywords: ['옆으로 흐르는 글', '전광판 글자', '지나가는 띠', '공지가 흘러감'],
      use: '짧은 소식 여러 개를 한 띠로 흘릴 때.',
      diff: { 'announcement-bar': '글이 옆으로 흐른다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'marquee',
          '마키, 두 바퀴 흐르기',
          `<span class="ui-marquee"><span class="ui-marquee__track"><span>${marqueeText}</span><span aria-hidden="true">${marqueeText}</span></span></span><span class="demo-tm__note">누르면 두 바퀴, 올리면 멈춤</span>`,
        ),
    },
    {
      id: 'text-scramble',
      ko: '텍스트 스크램블',
      en: 'Text scramble',
      also: ['스크램블', '디코딩 효과'],
      keywords: [
        '글자가 마구 바뀌다 맞춰짐',
        '암호가 풀리는 효과',
        '뒤섞인 글자',
        '기계가 읽는 듯',
      ],
      use: '코드나 번호가 풀려 나오는 느낌을 줄 때.',
      diff: { typewriter: '자리는 다 있고 글자가 바뀐다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'text-scramble',
          '텍스트 스크램블',
          `<span class="ui-text-scramble"><span class="ui-text-scramble__text ui-mono" data-text="PLAN A-101">PLAN A-101</span><span class="ui-text-scramble__label">도면 번호</span></span>`,
        ),
    },
    {
      id: 'highlight-sweep',
      ko: '하이라이트 스윕',
      en: 'Highlight sweep',
      also: ['형광펜 효과', '마커 애니메이션'],
      keywords: [
        '형광펜이 그어짐',
        '색 띠가 지나가며 칠함',
        '밑줄이 그려짐',
        '중요한 말에 펜이 지나감',
      ],
      use: '읽는 눈을 한 구절로 끌어 올 때.',
      diff: { highlight: '칠이 그어지는 움직임' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'highlight-sweep',
          '하이라이트 스윕',
          `<span class="ui-highlight-sweep">접수는 <mark class="ui-highlight-sweep__pen">금요일 17시</mark>까지입니다.</span>`,
        ),
    },
    {
      id: 'mask-reveal',
      ko: '마스크 리빌',
      en: 'Mask reveal',
      also: ['라인 리빌', '클립 리빌'],
      keywords: [
        '가려진 글이 밀려 올라옴',
        '선 아래에서 솟는 글자',
        '잘린 틈에서 나타남',
        '줄마다 올라오는 제목',
      ],
      use: '큰 제목을 줄마다 틈에서 밀어 올릴 때.',
      diff: { 'word-stagger': '보이지 않는 선 아래에서 나온다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'mask-reveal',
          '마스크 리빌',
          `<span class="ui-mask-reveal"><span class="ui-mask-reveal__line"><span style="--_i:0">대지와 길이</span></span><span class="ui-mask-reveal__line"><span style="--_i:1">만나는 자리</span></span></span>`,
        ),
    },
    {
      id: 'blur-in',
      ko: '블러 인',
      en: 'Blur in',
      also: ['포커스 인', '흐림 등장'],
      keywords: ['흐릿하다 또렷해짐', '초점이 맞으며 나타남', '뿌옇게 시작', '안개가 걷히듯'],
      use: '글을 부드럽게 또렷하게 들일 때.',
      diff: { fade: '흐림이 걷히며 나타난다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'blur-in',
          '블러 인',
          `<span class="ui-blur-in"><b>빛이 드는 거실</b><span>남쪽 창 2.4m</span></span>`,
        ),
    },
    {
      id: 'rolling-number',
      ko: '롤링 넘버',
      en: 'Rolling number',
      also: ['오도미터', '숫자 굴리기'],
      keywords: [
        '숫자가 굴러 바뀜',
        '계기판 숫자',
        '자리마다 돌아가는 숫자',
        '수가 바뀔 때 돌아감',
      ],
      use: '바뀐 수를 자리마다 굴려 알릴 때.',
      diff: { 'count-up': '바뀐 자리만 굴러 바뀐다' },
      tokens: [],
      wide: true,
      stage: () =>
        frame(
          'rolling-number',
          '롤링 넘버, 하나 더하기',
          `<span class="ui-rolling-number"><span class="ui-rolling-number__n ui-mono" data-n="418" aria-live="polite">${digits(418)}</span><span class="ui-rolling-number__label">받은 의견</span></span>`,
        ),
    },
  ],
};

/* typewriter: one letter every 70ms; the caret blinks three times when done and rests */
const typewriter = (el: El) => {
  const t = $('.ui-typewriter__text', el),
    full = t.dataset.full || (t.dataset.full = t.textContent);
  clearInterval(el._tw);
  let i = 0;
  t.textContent = '';
  el.dataset.typing = 'true';
  el._tw = setInterval(() => {
    t.textContent = full.slice(0, ++i);
    if (i >= full.length) {
      clearInterval(el._tw);
      el.dataset.typing = 'false';
    }
  }, 70);
};

/* count-up: from 0 to the number, fast first and slow at the end */
const countUp = (el: El) => {
  const n = $('.ui-count-up__n', el),
    to = +n.dataset.to!,
    t0 = performance.now(),
    dur = 1200;
  cancelAnimationFrame(el._cu);
  const tick = (now: number) => {
    const k = Math.min(1, (now - t0) / dur),
      e = 1 - Math.pow(1 - k, 3);
    n.textContent = Math.round(to * e).toLocaleString('ko-KR');
    if (k < 1) el._cu = requestAnimationFrame(tick);
  };
  el._cu = requestAnimationFrame(tick);
};

/* text scramble: every place shows random signs, then the right letters settle from left to right */
const signs = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789#%&';
const scramble = (el: El) => {
  const s = $('.ui-text-scramble__text', el),
    text = s.dataset.text!;
  clearInterval(el._sc);
  let f = 0;
  el._sc = setInterval(() => {
    f++;
    s.textContent = text
      .split('')
      .map((c, i) =>
        c === ' ' || f > 6 + i * 2.5 ? c : signs[Math.floor(Math.random() * signs.length)],
      )
      .join('');
    if (f > 6 + text.length * 2.5) {
      clearInterval(el._sc);
      s.textContent = text;
    }
  }, 40);
};

/* rolling number: each press adds a few; each digit rolls to its new place */
const roll = (el: El) => {
  const n = $('.ui-rolling-number__n', el),
    v = +n.dataset.n! + 7 + Math.floor(Math.random() * 6);
  n.dataset.n = v as any;
  String(v)
    .padStart(4, '0')
    .split('')
    .forEach((d, i) => {
      $$('.ui-rolling-number__reel', n)[i]!.style.setProperty('--_d', d);
    });
  n.setAttribute('aria-label', String(v));
};

const play: Record<string, (el: El) => void> = {
  typewriter,
  'count-up': countUp,
  'text-scramble': scramble,
  'rolling-number': roll,
};

/* type-motion: a press replays the movement. CSS movements run under [data-run]; it is taken off
   and put back so they start again */
UI.part('type-motion', (el) => {
  on(el, 'click', () => {
    el.removeAttribute('data-run');
    void el.offsetWidth;
    el.dataset.run = 'true';
    if (play[el.dataset.for!]) play[el.dataset.for!]!(el);
  });
  if (el.dataset.for === 'marquee')
    on($('.ui-marquee__track', el), 'animationend', () => el.removeAttribute('data-run'));
});
