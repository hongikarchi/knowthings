/* Topic: UX 심리 (UX psychology). Registry and behaviour; the look is in psychology.css.
   Each law is a small sample to be felt, not read: a stopwatch for Hick and Fitts, a switch that
   takes the anchor, the decoy, the default or the proof away so the difference shows.
   Figures marked 예시 are illustrations, not measurements. */
import { UI, type Topic } from '../ui';

const { icon, $, $$, on } = UI;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}초`;
/* a two-way switch shown as the shared segmented control */
const seg = (label: string, list: [string, string][], current: string) =>
  `<span class="ui-segmented-control" data-size="s" role="radiogroup" aria-label="${label}" data-ui="radios">${list
    .map(
      ([v, text]) =>
        `<button type="button" role="radio" data-value="${v}" aria-checked="${v === current}" tabindex="${v === current ? 0 : -1}">${text}</button>`,
    )
    .join('')}</span>`;
/* the sample follows its switch: data-v on the frame */
UI.part('psychology-switch', (el) =>
  on(el, 'ui-pick', (e) => {
    el.dataset.v = e.detail.dataset.value;
  }),
);

const drawings = [
  '배치도',
  '평면도',
  '입면도',
  '단면도',
  '상세도',
  '창호도',
  '구조도',
  '설비도',
  '전기도',
  '조경도',
  '투시도',
  '일람표',
];

export const psychology: Topic = {
  id: 'psychology',
  ko: 'UX 심리',
  en: 'UX psychology',
  group: 'terms',
  kind: 'term',
  note: '사람이 화면을 보고 고르는 버릇. 알고 쓰되 속이는 데 쓰지 않는다',
  items: [
    {
      id: 'hicks-law',
      ko: '힉의 법칙',
      en: "Hick's law",
      also: ['힉-하이먼 법칙', '선택지 과부하'],
      keywords: [
        '고를 것이 많으면 느려짐',
        '선택지 줄이기',
        '메뉴가 길면 망설임',
        '고르는 데 걸리는 시간',
      ],
      use: '고를 것은 적게, 나머지는 접어 두기.',
      diff: {
        'fitts-law': '고르는 시간, 누르는 시간이 아님',
        'decoy-effect': '수가 아니라 무엇이 끼었나',
      },
      tokens: [],
      wide: true,
      stage:
        () => `<div class="demo-screen ui-hicks-law" data-ui="hicks-law psychology-switch" data-v="3">
          <span class="ui-hicks-law__head"><span>찾기 <b>단면도</b> <output class="ui-hicks-law__time ui-mono" aria-live="polite"></output></span>${seg(
            '선택지 수',
            [
              ['3', '3개'],
              ['12', '12개'],
            ],
            '3',
          )}</span>
          <span class="ui-hicks-law__list">${drawings.map((d, i) => `<button type="button" class="ui-hicks-law__opt" data-n="${i}">${d}</button>`).join('')}</span>
        </div>`,
    },
    {
      id: 'fitts-law',
      ko: '피츠의 법칙',
      en: "Fitts's law",
      also: ['피츠 법칙', '표적 크기와 거리'],
      keywords: [
        '크고 가까우면 누르기 쉬움',
        '작은 단추는 놓침',
        '자주 쓰는 것은 크게',
        '멀수록 오래 걸림',
      ],
      use: '자주 누르는 것은 크게, 손 가까이.',
      diff: { 'hicks-law': '고르기가 아니라 누르기의 시간' },
      tokens: [],
      wide: true,
      stage: () => `<div class="demo-screen ui-fitts-law" data-ui="fitts-law">
          <button type="button" class="ui-fitts-law__start">시작</button>
          <button type="button" class="ui-fitts-law__near" data-t="near">가깝고 큼<output class="ui-mono">–</output></button>
          <button type="button" class="ui-fitts-law__far" data-t="far" aria-label="멀고 작음"></button>
          <span class="ui-fitts-law__far-label">멀고 작음 <output class="ui-mono">–</output></span>
        </div>`,
    },
    {
      id: 'anchoring',
      ko: '앵커링 효과',
      en: 'Anchoring',
      also: ['기준점 효과', '닻 내림 효과'],
      keywords: [
        '처음 본 값이 기준이 됨',
        '정가를 긋고 할인가',
        '비싼 것을 먼저 보여 줌',
        '첫 숫자에 끌림',
      ],
      use: '비교할 값은 진짜 값만 보여 주기.',
      diff: {
        'decoy-effect': '선택지가 아니라 숫자 하나가 기준',
        'hidden-costs': '처음 값이 끝 값이 아닐 때와 다르다',
      },
      tokens: [],
      wide: true,
      stage: () => `<div class="demo-screen ui-anchoring" data-ui="psychology-switch" data-v="on">
          <span class="ui-anchoring__card"><span>모형 재료 세트</span><s class="ui-mono">120,000원</s><b class="ui-mono">79,000원</b></span>
          ${seg(
            '정가',
            [
              ['on', '정가'],
              ['off', '없음'],
            ],
            'on',
          )}
          <span class="ui-anchoring__say" data-for="on">120,000원이 기준이 되어 싸 보임</span><span class="ui-anchoring__say" data-for="off">기준이 없어 그냥 79,000원</span>
        </div>`,
    },
    {
      id: 'decoy-effect',
      ko: '미끼 효과',
      en: 'Decoy effect',
      also: ['유인 효과', '비대칭 지배'],
      keywords: [
        '일부러 넣은 어중간한 선택지',
        '가운데 것 때문에 비싼 것이 좋아 보임',
        '세 가지 요금제',
        '비교용 선택지',
      ],
      use: '선택지마다 고를 까닭이 있게.',
      diff: {
        anchoring: '숫자 하나가 아니라 끼워 넣은 선택지',
        'hicks-law': '수가 아니라 무엇이 끼었나',
      },
      tokens: [],
      wide: true,
      stage:
        () => `<div class="demo-screen ui-decoy-effect" data-ui="psychology-switch" data-v="on">
          <span class="ui-decoy-effect__plans">
            <span class="ui-decoy-effect__plan" style="--_share: 0.6; --_with: 0.2"><b>기본 <span class="ui-mono">5GB</span></b><span class="ui-mono">9,900</span><i></i></span>
            <span class="ui-decoy-effect__plan" data-decoy style="--_share: 0; --_with: 0.05"><b>미끼 <span class="ui-mono">20GB</span></b><span class="ui-mono">18,900</span><i></i></span>
            <span class="ui-decoy-effect__plan" style="--_share: 0.4; --_with: 0.75"><b>프로 <span class="ui-mono">100GB</span></b><span class="ui-mono">19,900</span><i></i></span>
          </span>
          <span class="ui-decoy-effect__foot">${seg(
            '미끼',
            [
              ['on', '미끼 있음'],
              ['off', '없음'],
            ],
            'on',
          )}<small>막대: 고른 비율 예시</small></span>
        </div>`,
    },
    {
      id: 'default-effect',
      ko: '기본값 효과',
      en: 'Default effect',
      also: ['기본 설정 효과', '현상 유지 편향'],
      keywords: [
        '미리 골라 둔 것을 그대로 씀',
        '처음 설정을 안 바꿈',
        '추천 표시된 선택',
        '대부분 그대로 둠',
      ],
      use: '기본값은 그 사람에게 가장 나은 것으로.',
      diff: {
        'pre-checked-consent': '기본값을 그 사람 편에 둔다',
        'loss-aversion': '바꾸기 귀찮아 그대로 둔다',
      },
      tokens: [],
      wide: true,
      stage:
        () => `<div class="demo-screen ui-default-effect" data-ui="psychology-switch" data-v="on">
          <span class="ui-default-effect__head"><span>열 명이 고름 (예시)</span>${seg(
            '기본값',
            [
              ['on', '기본값'],
              ['off', '없음'],
            ],
            'on',
          )}</span>
          <span class="ui-default-effect__rows">${(
            [
              ['흑백', 8, 3],
              ['컬러', 1, 4],
              ['양면', 1, 3],
            ] as [string, number, number][]
          )
            .map(
              ([w, a, b], i) =>
                `<span class="ui-default-effect__row"${i ? '' : ' data-default'}><span>${w}${i ? '' : '<small> (기본)</small>'}</span><span class="ui-default-effect__dots">${Array.from({ length: 10 }, (_, k) => `<i${k < a ? ' data-a' : ''}${k < b ? ' data-b' : ''}></i>`).join('')}</span></span>`,
            )
            .join('')}</span>
        </div>`,
    },
    {
      id: 'loss-aversion',
      ko: '손실 회피',
      en: 'Loss aversion',
      also: ['손실 혐오', '손해 회피'],
      keywords: [
        '잃는 것이 더 크게 느껴짐',
        '놓치지 마세요 문구',
        '사라질 혜택',
        '같은 돈도 잃을 때 더 아픔',
      ],
      use: '잃는다는 말로 겁주지 말고 얻는 것을 말하기.',
      diff: {
        'fake-countdown': '시간 압박 없이 말투만 바뀜',
        'default-effect': '귀찮음이 아니라 아까움',
      },
      tokens: [],
      wide: true,
      stage:
        () => `<div class="demo-screen ui-loss-aversion" data-ui="psychology-switch" data-v="gain">
          ${seg(
            '말투',
            [
              ['gain', '얻는 말'],
              ['loss', '잃는 말'],
            ],
            'gain',
          )}
          <span class="ui-loss-aversion__say" data-for="gain">지금 가입하면 <b class="ui-mono">3,000원</b>을 받아요</span><span class="ui-loss-aversion__say" data-for="loss">오늘 안 하면 <b class="ui-mono">3,000원</b>을 잃어요</span>
          <span class="ui-loss-aversion__meter"><span>느끼는 크기</span><i></i><span class="ui-mono ui-loss-aversion__x"></span></span>
        </div>`,
    },
    {
      id: 'social-proof',
      ko: '사회적 증거',
      en: 'Social proof',
      also: ['밴드왜건 효과', '동조 효과'],
      keywords: [
        '남들이 쓴다는 표시',
        '별점과 후기 수',
        '몇 명이 골랐는지',
        '많이 고른 것을 따라 고름',
      ],
      use: '증거는 실제 수만, 출처와 함께.',
      diff: {
        'fake-scarcity': '없는 사람 수가 아니라 실제 수',
        'von-restorff': '눈에 띄기가 아니라 남들이 고름',
      },
      tokens: [],
      wide: true,
      stage:
        () => `<div class="demo-screen ui-social-proof" data-ui="psychology-switch" data-v="on">
          <span class="ui-social-proof__cards">
            <span class="ui-social-proof__card"><b>A 레이아웃</b><span class="ui-social-proof__proof">${icon('users')}<span class="ui-mono">1,284</span>명 고름</span></span>
            <span class="ui-social-proof__card"><b>B 레이아웃</b><span class="ui-social-proof__proof">${icon('users')}<span class="ui-mono">37</span>명 고름</span></span>
          </span>
          ${seg(
            '고른 사람 수',
            [
              ['on', '수 보임'],
              ['off', '없음'],
            ],
            'on',
          )}
        </div>`,
    },
    {
      id: 'goal-gradient',
      ko: '목표 가속 효과',
      en: 'Goal gradient',
      also: ['목표 기울기 효과', '결승점 효과'],
      keywords: [
        '끝이 보이면 더 열심히',
        '거의 다 찬 막대',
        '도장이 미리 찍힌 쿠폰',
        '남은 칸이 적을수록 서두름',
      ],
      use: '진행은 보여 주되 미리 찬 칸은 사실대로.',
      diff: { 'progress-bar': '막대가 아니라 끝이 가까운 느낌' },
      tokens: [],
      wide: true,
      stage: () => `<div class="demo-screen ui-goal-gradient" data-ui="goal-gradient">
          ${(
            [
              [8, 0, '빈 8칸'],
              [10, 2, '10칸 중 2칸 찍힘'],
            ] as [number, number, string][]
          )
            .map(
              ([n, pre, label]) =>
                `<span class="ui-goal-gradient__card" data-pre="${pre}" aria-label="${label}"><span class="ui-goal-gradient__slots">${Array.from({ length: n }, (_, i) => `<i${i < pre ? ' data-on' : ''}></i>`).join('')}</span><span class="ui-goal-gradient__left ui-mono">남은 8</span></span>`,
            )
            .join('')}
          <button type="button" class="ui-button" data-size="s">${icon('check')}도장 찍기</button>
        </div>`,
    },
    {
      id: 'von-restorff',
      ko: '폰 레스토프 효과',
      en: 'Von Restorff effect',
      also: ['고립 효과', '튀는 것 효과'],
      keywords: [
        '혼자 다른 것이 눈에 띔',
        '하나만 색이 다름',
        '튀는 것이 기억에 남음',
        '강조는 하나만',
      ],
      use: '강조는 화면에 하나만.',
      diff: {
        'social-proof': '남들이 아니라 생김새가 끈다',
        'type-hierarchy': '단계가 아니라 혼자 다름',
      },
      tokens: [],
      wide: true,
      stage:
        () => `<div class="demo-screen ui-von-restorff" data-ui="psychology-switch" data-v="one">
          <span class="ui-von-restorff__chips">${['평면', '단면', '입면', '배치', '상세'].map((w, i) => `<span class="ui-von-restorff__chip"${i === 3 ? ' data-odd' : ''}>${w}</span>`).join('')}</span>
          ${seg(
            '강조',
            [
              ['none', '같게'],
              ['one', '하나만'],
              ['all', '모두'],
            ],
            'one',
          )}
        </div>`,
    },
  ],
};

/* Hick: the clock starts when the list is shown (or changed) and stops on the right drawing */
UI.part('hicks-law', (el) => {
  const out = $('.ui-hicks-law__time', el);
  const shuffle = () => {
    const n = +el.dataset.v!,
      opts = $$('.ui-hicks-law__opt', el);
    const order = opts.map((_, i) => i).sort(() => Math.random() - 0.5);
    opts.forEach((o, i) => {
      o.style.order = order[i] as any;
      o.hidden = n === 3 ? ![1, 3, 5].includes(i) : false;
    });
    el._t0 = performance.now();
  };
  shuffle();
  on(el, 'ui-pick', () =>
    setTimeout(() => {
      shuffle();
      out.textContent = '';
    }),
  );
  on(el, 'click', (e) => {
    const o = e.target.closest('.ui-hicks-law__opt');
    if (!o) return;
    if (o.textContent !== '단면도') {
      out.textContent = '아님';
      return;
    }
    out.textContent = secs(performance.now() - el._t0);
    shuffle();
  });
});

/* Fitts: press 시작, then one of the two targets; each keeps its last time */
UI.part('fitts-law', (el) => {
  on($('.ui-fitts-law__start', el), 'click', () => {
    el._t0 = performance.now();
    el.dataset.armed = 'true';
  });
  on(el, 'click', (e) => {
    const t = e.target.closest('[data-t]');
    if (!t || el.dataset.armed !== 'true') return;
    el.dataset.armed = 'false';
    const out =
      t.dataset.t === 'near'
        ? $('.ui-fitts-law__near output', el)
        : $('.ui-fitts-law__far-label output', el);
    out.textContent = secs(performance.now() - el._t0);
  });
});

/* goal gradient: one stamp on both cards; the pre-stamped one looks closer although both need 8 */
UI.part('goal-gradient', (el) =>
  on($('button', el), 'click', () => {
    let done = true;
    $$('.ui-goal-gradient__card', el).forEach((c) => {
      const next = $('i:not([data-on])', c);
      if (next) next.setAttribute('data-on', '');
      const left = $$('i:not([data-on])', c).length;
      $('.ui-goal-gradient__left', c).textContent = `남은 ${left}`;
      if (left) done = false;
    });
    if (done)
      setTimeout(
        () =>
          $$('.ui-goal-gradient__card', el).forEach((c) => {
            $$('i', c).forEach((x, i) => x.toggleAttribute('data-on', i < +c.dataset.pre!));
            $('.ui-goal-gradient__left', c).textContent = '남은 8';
          }),
        900,
      );
  }),
);
