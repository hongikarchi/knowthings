/* Topic: 움직임 (Motion). Registry and behaviour; the look is in motion.css.
   The words for how a thing moves. Each sample is one frame that rests on its end state and plays the
   movement once when pressed (press again to replay). Its curve or timing is drawn beside it; the
   numbers come from one spec per item below, which also drives the CSS and gives the figures shown in
   the panel (item spec, not printed in the cell), so the figures, the drawing and the movement cannot
   disagree. Where a demo travels, a faint hollow dot moves at
   an even speed above the eased one, for comparison. */
import { UI, type Topic } from '../ui';

const { icon, $, $$, on } = UI;

/* ---- curves: one source for the movement, the drawing and the figures ---- */
const bezier = (x1: number, y1: number, x2: number, y2: number) => {
  const at = (a: number, b: number, t: number) =>
    3 * a * (1 - t) * (1 - t) * t + 3 * b * (1 - t) * t * t + t * t * t;
  return (x: number) => {
    let lo = 0,
      hi = 1,
      t = x;
    for (let i = 0; i < 30; i++) {
      t = (lo + hi) / 2;
      at(x1, x2, t) < x ? (lo = t) : (hi = t);
    }
    return at(y1, y2, t);
  };
};
/* a damped spring released from 0 towards 1 (mass 1) */
const spring = (k: number, c: number) => {
  const w0 = Math.sqrt(k),
    z = c / (2 * w0),
    wd = w0 * Math.sqrt(1 - z * z);
  return (T: number) => (t: number) => {
    const s = t * T;
    return 1 - Math.exp(-z * w0 * s) * (Math.cos(wd * s) + ((z * w0) / wd) * Math.sin(wd * s));
  };
};
const bounceOut = (x: number) => {
  const n = 7.5625,
    d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
};
const linearOf = (f: (x: number) => number, n = 96) =>
  `linear(${Array.from({ length: n + 1 }, (_, i) => +f(i / n).toFixed(4)).join(', ')})`;
const short = (n: number) => String(n).replace(/^0\./, '.');
const cubic = (...p: [number, number, number, number]) => ({
  css: `cubic-bezier(${p.join(', ')})`,
  f: bezier(...p),
  text: `cubic-bezier(${p.map(short).join(',')})`,
});
const springOf = (k: number, c: number, T: number) => ({
  f: spring(k, c)(T),
  text: `spring(1, ${k}, ${c})`,
});
const decel = cubic(0, 0, 0.2, 1);

const spec: Record<
  string,
  {
    css?: string;
    f: (x: number) => number;
    text: string;
    ms: number;
    gap?: number;
    change?: string[];
  }
> = {
  'ease-in': { ...cubic(0.4, 0, 1, 1), ms: 800 },
  'ease-out': { ...decel, ms: 800 },
  spring: { ...springOf(180, 12, 0.9), ms: 900 },
  bounce: { f: bounceOut, text: 'bounce-out', ms: 900 },
  stagger: { ...decel, ms: 240, gap: 60 },
  fade: { ...decel, ms: 400, change: ['투명도', 'opacity 0 → 1'] },
  slide: { ...decel, ms: 400, change: ['거리', 'x 100% → 0'] },
  'zoom-transition': { ...decel, ms: 400, change: ['크기', 'scale .85 → 1'] },
  'shared-element-transition': {
    ...decel,
    ms: 400,
    change: ['바뀌는 것', '같은 그림의 자리와 크기'],
  },
};
Object.values(spec).forEach((s) => {
  if (!s.css) s.css = linearOf(s.f);
});

/* the drawing of a curve: time to the right, progress up; the dashed line is an even speed */
const plot = (id: string, lo = 0, hi = 1) => {
  const f = spec[id]!.f,
    y = (v: number) => (40 - ((v - lo) / (hi - lo)) * 40).toFixed(2);
  const d = Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${i} ${y(f(i / 40))}`).join(' ');
  return `<svg class="demo-motion__plot" viewBox="-2 -2 44 44" aria-hidden="true"><path class="demo-motion__even" d="M0 ${y(0)} L40 ${y(1)}"/><path d="${d}"/></svg>`;
};
const stairs = (id: string) => {
  const s = spec[id]!,
    w = (40 * s.ms) / (s.ms + 4 * s.gap!);
  return `<svg class="demo-motion__plot" viewBox="-2 -2 44 44" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<rect x="${((i * 40 * s.gap!) / (s.ms + 4 * s.gap!)).toFixed(2)}" y="${4 + i * 7.5}" width="${w.toFixed(2)}" height="4" rx="1"/>`).join('')}</svg>`;
};
/* the figures of an item for the panel (수치): what changes, the time, the gap, the curve */
const figures = (id: string) => {
  const s = spec[id]!;
  return [
    s.change,
    [s.gap ? '하나의 시간' : '시간', `${s.ms}ms`],
    s.gap && ['간격', `${s.gap}ms`],
    ['움직임 곡선', s.text],
  ].filter(Boolean);
};

const again = `<span class="demo-motion__again" aria-hidden="true">${icon('rotate-ccw')}</span>`;
const frame = (id: string, label: string, side: string, area: string) => {
  const s = spec[id]!;
  return `<button type="button" class="demo-motion" data-ui="motion-demo" data-for="${id}" data-demo-motion aria-label="${label}, 다시 보기" style="--_ease:${s.css}; --_dur:${s.ms}ms${s.gap ? `; --_gap:${s.gap}ms` : ''}"><span class="demo-motion__row">${side}<span class="demo-motion__area">${area}</span></span>${again}</button>`;
};
const rails =
  '<span class="demo-motion__rail" data-even><i></i></span><span class="demo-motion__rail"><i></i></span>';
const mini = (inner: string) => `<span class="demo-motion__screen">${inner}</span>`;

export const motion: Topic = {
  id: 'motion',
  ko: '움직임',
  en: 'Motion',
  group: 'terms',
  kind: 'term',
  note: '화면 속 것이 움직이는 방식을 부르는 말',
  items: [
    {
      id: 'ease-in',
      ko: '이즈 인',
      en: 'Ease in',
      also: ['가속', '천천히 시작', 'ease-in'],
      keywords: [
        '천천히 출발해 빨라짐',
        '점점 빨라지는 움직임',
        '나갈 때 쓰는 곡선',
        '처음이 느림',
      ],
      use: '화면 밖으로 사라지는 것을 움직일 때.',
      diff: { 'ease-out': '느리게 시작해 빠르게 끝난다' },
      tokens: [],
      spec: figures('ease-in'),
      wide: true,
      stage: () => frame('ease-in', '이즈 인', plot('ease-in'), rails),
    },
    {
      id: 'ease-out',
      ko: '이즈 아웃',
      en: 'Ease out',
      also: ['감속', '천천히 멈춤', 'ease-out'],
      keywords: [
        '빠르게 와서 천천히 멈춤',
        '점점 느려지는 움직임',
        '들어올 때 쓰는 곡선',
        '끝이 부드러움',
      ],
      use: '화면에 들어와 멈추는 것을 움직일 때.',
      diff: { 'ease-in': '빠르게 시작해 천천히 멈춘다', spring: '넘치지 않고 곧게 선다' },
      tokens: ['motion/ease'],
      spec: figures('ease-out'),
      wide: true,
      stage: () => frame('ease-out', '이즈 아웃', plot('ease-out'), rails),
    },
    {
      id: 'spring',
      ko: '스프링',
      en: 'Spring',
      also: ['스프링 애니메이션', '탄성', '오버슈트'],
      keywords: ['살짝 지나쳤다 돌아옴', '용수철처럼 멈춤', '튕기듯 자리 잡음', '말랑한 움직임'],
      use: '손으로 놓은 것이 제자리를 찾을 때.',
      diff: { bounce: '목표를 지나쳤다 돌아온다', 'ease-out': '한 번 넘쳤다 선다' },
      tokens: [],
      spec: figures('spring'),
      wide: true,
      stage: () => frame('spring', '스프링', plot('spring', -0.1, 1.3), rails),
    },
    {
      id: 'bounce',
      ko: '바운스',
      en: 'Bounce',
      also: ['튕김', '통통 튀기', 'bounce-out'],
      keywords: [
        '바닥에 닿아 통통 튐',
        '공이 떨어져 튀는 움직임',
        '점점 작게 튀다 멈춤',
        '장난스러운 착지',
      ],
      use: '떨어져 닿는 느낌을 가볍게 줄 때.',
      diff: { spring: '넘지 않고 바닥에서 되튄다' },
      tokens: [],
      spec: figures('bounce'),
      wide: true,
      stage: () =>
        frame('bounce', '바운스', plot('bounce'), '<span class="demo-motion__drop"><i></i></span>'),
    },
    {
      id: 'stagger',
      ko: '스태거',
      en: 'Stagger',
      also: ['순차 등장', '시차 애니메이션', '연쇄 등장'],
      keywords: [
        '하나씩 차례로 나타남',
        '조금씩 늦게 따라옴',
        '목록이 줄줄이 등장',
        '물결처럼 이어짐',
      ],
      use: '목록이나 카드 여럿을 차례로 들일 때.',
      diff: { 'word-stagger': '글이 아니라 여러 덩어리', fade: '같은 움직임에 시차를 둔다' },
      tokens: [],
      spec: figures('stagger'),
      wide: true,
      stage: () =>
        frame(
          'stagger',
          '스태거',
          stairs('stagger'),
          `<span class="demo-motion__rows">${[0, 1, 2, 3, 4].map((i) => `<i style="--_i:${i}"></i>`).join('')}</span>`,
        ),
    },
    {
      id: 'fade',
      ko: '페이드',
      en: 'Fade',
      also: ['페이드 인', '페이드 아웃', '디졸브'],
      keywords: ['서서히 나타남', '투명했다가 진해짐', '자리는 그대로 흐려짐', '부드럽게 사라짐'],
      use: '자리를 바꾸지 않고 나타나거나 사라질 때.',
      diff: { 'cross-fade': '하나만 나타나거나 사라진다', slide: '움직이지 않고 진해진다' },
      tokens: [],
      spec: figures('fade'),
      wide: true,
      stage: () =>
        frame(
          'fade',
          '페이드',
          plot('fade'),
          mini('<span class="demo-motion__toast">저장했습니다</span>'),
        ),
    },
    {
      id: 'slide',
      ko: '슬라이드',
      en: 'Slide',
      also: ['슬라이드 인', '밀려 들어오기'],
      keywords: [
        '옆에서 밀려 들어옴',
        '가장자리에서 나오는 판',
        '서랍처럼 나옴',
        '미끄러져 들어옴',
      ],
      use: '가장자리에서 판이 들어올 때.',
      diff: { 'push-transition': '뒤 화면은 그대로 있다', fade: '흐려지지 않고 움직인다' },
      tokens: [],
      spec: figures('slide'),
      wide: true,
      stage: () =>
        frame(
          'slide',
          '슬라이드',
          plot('slide'),
          mini(
            '<span class="demo-motion__panel"><b>필터</b><span class="demo-lines"></span></span>',
          ),
        ),
    },
    {
      id: 'zoom-transition',
      ko: '줌 전환',
      en: 'Zoom transition',
      also: ['확대 전환', '스케일 전환', '줌 인'],
      keywords: [
        '가운데서 커지며 나타남',
        '작았다가 커지는 화면',
        '앞으로 다가오는 느낌',
        '확대되며 바뀜',
      ],
      use: '한 단계 안으로 들어가는 느낌을 줄 때.',
      diff: {
        'container-transform': '자리와 상관없이 가운데서 커진다',
        'shared-element-transition': '이어지는 것 없이 화면째 커진다',
      },
      tokens: [],
      spec: figures('zoom-transition'),
      wide: true,
      stage: () =>
        frame(
          'zoom-transition',
          '줌 전환',
          plot('zoom-transition'),
          mini(
            `<span class="demo-motion__tiles"><i></i><i></i><i></i></span><span class="demo-motion__zoomed">${UI.pic('plan')}</span>`,
          ),
        ),
    },
    {
      id: 'shared-element-transition',
      ko: '공유 요소 전환',
      en: 'Shared element transition',
      also: ['히어로 전환', '매직 무브', '공유 요소 애니메이션'],
      keywords: [
        '작은 그림이 커져 다음 화면이 됨',
        '같은 그림이 이어져 움직임',
        '목록에서 상세로 날아감',
        '눌러 보면 다시 작아짐',
      ],
      use: '목록의 그림이 상세의 같은 그림이 될 때.',
      diff: {
        'container-transform': '판이 아니라 그림 하나가 잇는다',
        'zoom-transition': '같은 그림이 자리를 옮긴다',
      },
      tokens: [],
      spec: figures('shared-element-transition'),
      wide: true,
      stage: () =>
        frame(
          'shared-element-transition',
          '공유 요소 전환',
          plot('shared-element-transition'),
          mini(
            `<span class="demo-motion__list"><i></i><i></i><i></i></span><span class="demo-motion__detail"><b>배치 검토</b><span class="demo-lines"></span></span><span class="demo-motion__shared">${UI.pic('site')}</span>`,
          ),
        ),
    },
  ],
};

/* every frame: a press replays its movement; the shared element goes there and back on each press */
UI.part('motion-demo', (el) =>
  on(el, 'click', () => {
    if (el.dataset.for === 'shared-element-transition') {
      el.dataset.view = el.dataset.view === 'detail' ? 'list' : 'detail';
      return;
    }
    el.removeAttribute('data-run');
    void el.offsetWidth;
    el.dataset.run = 'true';
  }),
);
