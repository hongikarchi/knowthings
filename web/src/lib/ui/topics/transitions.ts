/* Topic: 화면 전환 (Transitions). Registry and behaviour; the look is in transitions.css.
   The words for how one screen gives way to the next. Each sample is a small viewport with two
   screens, a list and a detail; a press goes to the other one, so presses alternate forward and back.
   In its corner, which way the next press goes. What moves and by how much (from the same spec that
   drives the movement) is not printed in the cell: it is the item's spec, shown in the panel. The
   movement is run with the Web Animations API so that forward and back are exact mirrors.
   At rest a frame is never the plain list: it stands part-way into its next run (cue, a fraction of
   the run's time), so the nine read apart before any press; a press plays the run on from there.
   shared-axis has no such point (its two screens are never seen together), so it rests on its own
   pose (rest) and a press plays its run from the start. */
import { UI, type Topic, type El, type Item } from '../ui';

const { icon, $, on } = UI;
const decel = 'cubic-bezier(0, 0, 0.2, 1)',
  standard = 'cubic-bezier(0.4, 0, 0.2, 1)';
const easeName: Record<string, string> = {
  [decel]: 'decel',
  [standard]: 'standard',
  linear: 'linear',
};
const X = (v: string) => `translateX(${v})`,
  Y = (v: string) => `translateY(${v})`;

type RunNodes = { fwd: boolean; from: El; to: El; A: El; B: El; vp: El };
type Spec = {
  ms: number;
  ease: string;
  top: string;
  cue?: number;
  lines: [string, string][];
  run: (s: RunNodes) => [El, Keyframe[]][];
  rest?: (s: RunNodes) => Map<El, Keyframe>;
};

/* lines: what each screen does, as [name, value] for the panel.
   run(s) returns [node, keyframes] pairs; s.fwd is list → detail. top: which screen lies above.
   cue: the fraction of the run's time a frame rests at; rest(s): a pose per node instead of a cue. */
const specs: Record<string, Spec> = {
  'push-transition': {
    ms: 400,
    ease: standard,
    top: 'b',
    cue: 0.28,
    lines: [
      ['새 화면', 'x 100% → 0'],
      ['앞 화면', 'x 0 → -30%'],
    ],
    run: (s) =>
      s.fwd
        ? [
            [s.from, [{ transform: X('0') }, { transform: X('-30%') }]],
            [s.to, [{ transform: X('100%') }, { transform: 'none' }]],
          ]
        : [
            [s.from, [{ transform: X('0') }, { transform: X('100%') }]],
            [s.to, [{ transform: X('-30%') }, { transform: 'none' }]],
          ],
  },
  'present-modally': {
    ms: 400,
    ease: decel,
    top: 'b',
    cue: 0.065,
    lines: [
      ['새 화면', 'y 100% → 0'],
      ['앞 화면', '그대로, 가림막이 덮음'],
    ],
    run: (s) => [
      [s.B, [{ transform: Y(s.fwd ? '100%' : '0') }, { transform: Y(s.fwd ? '0' : '100%') }]],
      [$('.demo-tr__scrim', s.vp), [{ opacity: s.fwd ? 0 : 1 }, { opacity: s.fwd ? 1 : 0 }]],
    ],
  },
  'cross-fade': {
    ms: 400,
    ease: 'linear',
    top: 'in',
    cue: 0.5,
    lines: [
      ['앞 화면', 'opacity 1 → 0'],
      ['새 화면', 'opacity 0 → 1'],
    ],
    run: (s) => [
      [s.from, [{ opacity: 1 }, { opacity: 0 }]],
      [s.to, [{ opacity: 0 }, { opacity: 1 }]],
    ],
  },
  'cover-transition': {
    ms: 400,
    ease: decel,
    top: 'b',
    cue: 0.23,
    lines: [
      ['새 화면', 'x 100% → 0'],
      ['앞 화면', '그대로'],
    ],
    run: (s) => [
      [s.B, [{ transform: X(s.fwd ? '100%' : '0') }, { transform: X(s.fwd ? '0' : '100%') }]],
    ],
  },
  'reveal-transition': {
    ms: 400,
    ease: standard,
    top: 'a',
    cue: 0.29,
    lines: [
      ['앞 화면', 'x 0 → -100%'],
      ['새 화면', '그대로, 밑에 있음'],
    ],
    run: (s) => [
      [s.A, [{ transform: X(s.fwd ? '0' : '-100%') }, { transform: X(s.fwd ? '-100%' : '0') }]],
    ],
  },
  'flip-transition': {
    ms: 600,
    ease: 'linear',
    top: 'in',
    cue: 0.25,
    lines: [
      ['앞 화면', '세로 축 0° → -90°'],
      ['새 화면', '세로 축 90° → 0°'],
    ],
    run: (s) => {
      const k = s.fwd ? 1 : -1;
      return [
        [
          s.from,
          [
            { transform: 'rotateY(0deg)', easing: 'ease-in' },
            { transform: `rotateY(${-90 * k}deg)`, offset: 0.5 },
            { transform: `rotateY(${-90 * k}deg)` },
          ],
        ],
        [
          s.to,
          [
            { transform: `rotateY(${90 * k}deg)` },
            { transform: `rotateY(${90 * k}deg)`, offset: 0.5, easing: 'ease-out' },
            { transform: 'rotateY(0deg)' },
          ],
        ],
      ];
    },
  },
  'container-transform': {
    ms: 400,
    ease: standard,
    top: 'b',
    cue: 0.3,
    lines: [
      ['새 화면', '카드 → 화면 전체'],
      ['드러내는 방식', 'clip-path 펼침'],
    ],
    run: (s) => {
      const v = s.vp.getBoundingClientRect(),
        r = $('.demo-tr__card', s.A).getBoundingClientRect();
      /* before the first layout the card has no box yet: its place in the list, by eye */
      const card = v.width
          ? `inset(${r.top - v.top}px ${v.right - r.right}px ${v.bottom - r.bottom}px ${r.left - v.left}px round 4px)`
          : 'inset(24% 3% 56% 3% round 4px)',
        all = 'inset(0px 0px 0px 0px round 0px)';
      return [
        [
          s.B,
          s.fwd
            ? [
                { clipPath: card, opacity: 0.3 },
                { clipPath: all, opacity: 1 },
              ]
            : [
                { clipPath: all, opacity: 1 },
                { clipPath: card, opacity: 0 },
              ],
        ],
      ];
    },
  },
  'shared-axis': {
    ms: 400,
    ease: standard,
    top: 'in',
    lines: [
      ['두 화면', 'x 1.5rem'],
      ['앞 화면', '시간의 0.3에 꺼짐'],
    ],
    rest: (s) => {
      const k = s.fwd ? 1 : -1;
      return new Map([
        [s.from, { transform: X(`${-0.5 * k}rem`), opacity: 0.55 }],
        [s.to, { transform: X(`${1 * k}rem`), opacity: 0.3 }],
      ]);
    },
    run: (s) => {
      const k = s.fwd ? 1 : -1;
      return [
        [
          s.from,
          [
            { transform: X('0'), opacity: 1 },
            { opacity: 0, offset: 0.3 },
            { transform: X(`${-1.5 * k}rem`), opacity: 0 },
          ],
        ],
        [
          s.to,
          [
            { transform: X(`${1.5 * k}rem`), opacity: 0 },
            { opacity: 0, offset: 0.3 },
            { transform: 'none', opacity: 1 },
          ],
        ],
      ];
    },
  },
  'wipe-transition': {
    ms: 500,
    ease: standard,
    top: 'in',
    cue: 0.32,
    lines: [
      ['새 화면', 'clip-path로 드러남'],
      ['경계선', '화면을 쓸고 감'],
    ],
    run: (s) => [
      [
        s.to,
        [
          { clipPath: s.fwd ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)' },
          { clipPath: 'inset(0% 0% 0% 0%)' },
        ],
      ],
      [
        $('.demo-tr__edge', s.vp),
        [
          { left: s.fwd ? '100%' : '0%', opacity: 0 },
          { opacity: 1, offset: 0.05 },
          { opacity: 1, offset: 0.9 },
          { left: s.fwd ? '0%' : '100%', opacity: 0 },
        ],
      ],
    ],
  },
};

const screens = (id: string) =>
  `<span class="demo-tr__vp">
    <span class="demo-tr__screen" data-screen="a"><b>도면</b><span class="demo-tr__row demo-tr__card"><i>${UI.pic('plan')}</i>평면도</span><span class="demo-tr__row"><i></i>단면도</span><span class="demo-tr__row"><i></i>배치도</span></span>
    ${id === 'present-modally' ? '<span class="demo-tr__scrim"></span>' : ''}${id === 'wipe-transition' ? '<span class="demo-tr__edge"></span>' : ''}
    <span class="demo-tr__screen" data-screen="b" hidden><b>${icon('chevron-left')}평면도</b><span class="demo-tr__pic">${UI.pic('plan')}</span><span class="demo-lines"></span></span>
  </span>`.replace(/\n\s*/g, '');
const frame = (id: string, label: string) => {
  const s = specs[id];
  return `<button type="button" class="demo-tr" data-ui="transition-demo" data-for="${id}" data-at="a" data-demo-motion aria-label="${label}, 화면 바꾸기">${screens(id)}<b class="demo-tr__dir">목록 → 상세</b><span class="demo-tr__again" aria-hidden="true">${icon('rotate-ccw')}</span></button>`;
};

/* the figures of a run, shown in the right panel (수치), not in the cell */
const figures = (id: string) => {
  const s = specs[id]!;
  return [...s.lines, ['시간', `${s.ms}ms`], ['움직임 곡선', easeName[s.ease]]];
};
const item = (o: Item) => ({
  ...o,
  spec: figures(o.id),
  wide: true,
  stage: () => frame(o.id, o.ko),
});

export const transitions: Topic = {
  id: 'transitions',
  ko: '화면 전환',
  en: 'Transitions',
  group: 'terms',
  kind: 'term',
  note: '한 화면이 다음 화면에 자리를 내주는 방식을 부르는 말',
  items: [
    item({
      id: 'push-transition',
      ko: '푸시 전환',
      en: 'Push',
      also: ['푸시', '밀어내기 전환', '내비게이션 푸시'],
      keywords: [
        '새 화면이 옆에서 밀고 들어옴',
        '앞 화면이 조금 밀려남',
        '목록에서 상세로 들어감',
        '뒤로 가면 반대로',
      ],
      use: '한 단계 안으로 들어갈 때.',
      diff: {
        'cover-transition': '앞 화면도 함께 밀려난다',
        slide: '판이 아니라 화면째 바뀐다',
        'shared-axis': '흐려지지 않고 끝까지 민다',
      },
      tokens: [],
    }),
    item({
      id: 'present-modally',
      ko: '모달 표시',
      en: 'Present modally',
      also: ['프레젠트 모달리', '모달 프레젠테이션', '아래에서 올라오는 화면'],
      keywords: [
        '아래에서 화면이 올라옴',
        '뒤 화면은 어둡게 남음',
        '닫으면 아래로 내려감',
        '잠깐 다른 일을 하는 화면',
      ],
      use: '하던 일을 잠깐 멈추고 따로 할 때.',
      diff: {
        'cover-transition': '아래에서 올라와 뒤를 가린다',
        'bottom-sheet': '화면 거의 전체가 올라온다',
        'push-transition': '단계가 아니라 잠깐 띄운다',
      },
      tokens: [],
    }),
    item({
      id: 'cross-fade',
      ko: '크로스페이드',
      en: 'Cross-fade',
      also: ['디졸브', '교차 페이드', '겹쳐 바뀌기'],
      keywords: [
        '앞 화면이 흐려지며 새 화면이 진해짐',
        '자리는 그대로 바뀜',
        '부드럽게 겹쳐 바뀜',
        '움직임 없는 전환',
      ],
      use: '위치 관계 없이 내용만 바꿀 때.',
      diff: { fade: '둘이 같은 때 엇갈린다', 'shared-axis': '움직임 없이 겹쳐 바뀐다' },
      tokens: [],
    }),
    item({
      id: 'cover-transition',
      ko: '커버 전환',
      en: 'Cover',
      also: ['덮기 전환', '오버 전환', '커버'],
      keywords: [
        '새 화면이 위로 덮음',
        '앞 화면은 가만히 있음',
        '옆에서 미끄러져 덮음',
        '카드를 겹쳐 놓듯',
      ],
      use: '앞 화면을 그대로 두고 위에 올릴 때.',
      diff: {
        'push-transition': '앞 화면은 움직이지 않는다',
        'reveal-transition': '새 화면이 움직여 덮는다',
        'wipe-transition': '판이 통째로 미끄러진다',
      },
      tokens: [],
    }),
    item({
      id: 'reveal-transition',
      ko: '리빌 전환',
      en: 'Reveal',
      also: ['걷어내기 전환', '언커버', '드러내기'],
      keywords: [
        '앞 화면이 비켜나며 밑이 보임',
        '덮개를 걷어내는 듯',
        '새 화면은 밑에서 기다림',
        '커버의 반대',
      ],
      use: '이미 밑에 있던 화면을 드러낼 때.',
      diff: {
        'cover-transition': '앞 화면이 비켜난다',
        'wipe-transition': '경계가 아니라 판이 비켜난다',
      },
      tokens: [],
    }),
    item({
      id: 'flip-transition',
      ko: '플립 전환',
      en: 'Flip',
      also: ['뒤집기 전환', '카드 뒤집기', '플립'],
      keywords: [
        '카드를 뒤집듯 돌아감',
        '앞면과 뒷면이 바뀜',
        '세로 축으로 회전',
        '돌려서 보는 뒷면',
      ],
      use: '같은 것의 앞뒷면을 오갈 때.',
      diff: {
        'cross-fade': '돌아가며 앞뒤가 바뀐다',
        'push-transition': '옆이 아니라 뒷면으로 간다',
      },
      tokens: [],
    }),
    item({
      id: 'container-transform',
      ko: '컨테이너 트랜스폼',
      en: 'Container transform',
      also: ['컨테이너 변형', '카드 펼치기', '카드가 화면 되기'],
      keywords: [
        '누른 카드가 커져 화면이 됨',
        '카드 자리에서 펼쳐짐',
        '닫으면 카드로 접힘',
        '목록과 상세가 이어짐',
      ],
      use: '누른 카드가 그 상세로 펼쳐질 때.',
      diff: {
        'shared-element-transition': '그림 하나가 아니라 판 전체',
        'zoom-transition': '누른 자리에서 펼쳐진다',
        'present-modally': '아래가 아니라 카드에서 나온다',
      },
      tokens: [],
    }),
    item({
      id: 'shared-axis',
      ko: '공유 축 전환',
      en: 'Shared axis',
      also: ['셰어드 액시스', '축 전환', '단계 전환'],
      keywords: [
        '조금 밀리며 바뀌는 화면',
        '흐려졌다 진해지며 옆으로',
        '다음 단계로 넘어가는 느낌',
        '짧게 움직이는 전환',
      ],
      use: '나란한 단계나 탭 사이를 오갈 때.',
      diff: {
        'push-transition': '조금만 움직이고 흐려진다',
        'cross-fade': '방향이 있어 앞뒤를 말한다',
      },
      tokens: [],
    }),
    item({
      id: 'wipe-transition',
      ko: '와이프 전환',
      en: 'Wipe',
      also: ['와이프', '쓸어내기 전환', '닦아내기'],
      keywords: [
        '경계선이 화면을 쓸고 지나감',
        '새 화면이 선을 따라 드러남',
        '두 화면은 움직이지 않음',
        '자막 넘기듯',
      ],
      use: '두 화면을 움직이지 않고 갈아 끼울 때.',
      diff: {
        'cover-transition': '판은 그대로, 경계만 지난다',
        'reveal-transition': '두 화면 다 제자리에 있다',
      },
      tokens: [],
    }),
  ],
};

/* every frame: a press goes to the other screen; a press during a run cuts it and turns back.
   Between runs the frame rests part-way into the next run (see the head of this file). */
UI.part('transition-demo', (el) => {
  const spec = specs[el.dataset.for!]!,
    vp = $('.demo-tr__vp', el),
    A = $('[data-screen="a"]', vp),
    B = $('[data-screen="b"]', vp),
    dir = $('.demo-tr__dir', el);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const label = (fwd: boolean) => {
    dir.textContent = fwd ? '목록 → 상세' : '상세 → 목록';
  };
  let anims: Animation[] = [],
    phase = 'rest',
    turn = 0;
  /* lay both screens out for a run in this direction and start it; cue: stop at the resting point */
  const start = (fwd: boolean, cue: boolean) => {
    anims.forEach((a) => a.cancel());
    const s = { fwd, from: fwd ? A : B, to: fwd ? B : A, A, B, vp };
    A.hidden = false;
    B.hidden = false;
    const top = spec.top === 'in' ? s.to : spec.top === 'a' ? A : B;
    [A, B].forEach((x) => {
      x.style.zIndex = (x === top ? 3 : 1) as any;
    });
    const pairs = spec.run(s),
      pose = cue && spec.rest ? spec.rest(s) : null;
    const plain = (f: Keyframe) => {
      const { offset, easing, ...v } = f;
      return v;
    };
    anims = pose
      ? pairs
          .filter(([n]) => pose.has(n))
          .map(([n, f]) =>
            n.animate([plain(f[0]!), pose.get(n)!], {
              duration: 240,
              easing: standard,
              fill: 'both',
            }),
          )
      : pairs.map(([n, f]) =>
          n.animate(f, {
            duration: spec.ms,
            easing: spec.ease,
            fill: 'both',
            iterations: cue ? spec.cue : 1,
          }),
        );
  };
  const rest = (fwd: boolean, moving: boolean) => {
    start(fwd, true);
    phase = 'rest';
    label(fwd);
    if (!moving || still.matches) anims.forEach((a) => a.finish());
  };
  requestAnimationFrame(() => rest(true, false));
  on(el, 'click', () => {
    const fwd = el.dataset.at !== 'b',
      my = ++turn;
    if (phase === 'rest' && !spec.rest && anims.length)
      anims.forEach((a) => {
        a.effect!.updateTiming({ iterations: 1 });
        a.play();
      });
    else start(fwd, false);
    phase = 'run';
    el.dataset.at = fwd ? 'b' : 'a';
    label(fwd);
    Promise.all(anims.map((a) => a.finished))
      .then(() => {
        if (my !== turn) return;
        rest(!fwd, true);
      })
      .catch(() => {});
  });
});
