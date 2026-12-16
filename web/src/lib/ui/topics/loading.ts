/* Topic: 로딩 (Loading). Registry and behaviour; the look is in loading.css.
   Components with behaviour of their own: button-loading (the part of the same name, and
   UI.buttonLoading() for other topics to draw one) and top-loading-bar (start() and finish()
   on the element). Parts named loading-… belong to the samples only. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, $, $$, on } = UI;
const btn = UI.button;

/* ---------- markup ---------- */

const spinner = (p = {}, text = '불러오는 중') => {
  const v = { size: 'm', label: 'false', ...p };
  return `<span ${attrs('spinner', v)} role="status"${v.label === 'true' ? '' : ` aria-label="${text}"`}>${v.label === 'true' ? text : ''}</span>`;
};

const bone = (shape: string, motion = 'shimmer') =>
  `<span class="ui-skeleton" data-shape="${shape}" data-motion="${motion}"></span>`;

const bar = (p: Props, label: string, value?: number) => {
  const v = { type: 'determinate', size: 'm', ...p },
    known = v.type === 'determinate';
  return `<div ${attrs('progress-bar', v)}><span class="ui-progress-bar__label">${label}</span>${known ? `<output class="ui-progress-bar__value">${value}%</output>` : ''}<progress${known ? ` max="100" value="${value}"` : ''} aria-label="${label}"></progress></div>`;
};

const ring = (p: Props, value = 60, label = '진행') => {
  const v = { size: 'm', state: 'running', ...p },
    done = v.state === 'done';
  return `<span ${attrs('progress-ring', v)} role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${done ? 100 : value}" aria-label="${label}" style="--_at:${done ? 100 : value}"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="ui-progress-ring__track" cx="18" cy="18" r="15.5" pathLength="100"/><circle class="ui-progress-ring__fill" cx="18" cy="18" r="15.5" pathLength="100"/></svg><span class="ui-progress-ring__value">${done ? icon('check') : value}</span></span>`;
};

const stepNames = ['정보', '파일', '확인'];
const stepState = (i: number, n: number) => (i + 1 < n ? 'done' : i + 1 === n ? 'current' : 'todo');
const steps = (p: Props) => {
  const v = { step: '2', label: 'true', ...p },
    n = +v.step;
  return `<ol ${attrs('step-indicator', v)}>${stepNames
    .map((t, i) => {
      const s = stepState(i, n);
      return `<li data-state="${s}"${s === 'current' ? ' aria-current="step"' : ''}><span class="ui-step-indicator__mark">${s === 'done' ? icon('check', 's') : i + 1}</span><span class="ui-step-indicator__label">${t}</span></li>`;
    })
    .join('')}</ol>`;
};
/* moves a drawn step indicator to step n; one past the last step marks every step done */
const setStep = (ol: El, n: number) => {
  const list = $$('li', ol);
  ol.dataset.step = String(Math.min(n, list.length));
  list.forEach((li, i) => {
    const s = stepState(i, n);
    li.dataset.state = s;
    if (s === 'current') li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
    $('.ui-step-indicator__mark', li).innerHTML = s === 'done' ? icon('check', 's') : String(i + 1);
  });
};

/* a button that shows its own waiting: label, spinner and tick share one place */
const busyButton = (p = {}, t: Props = {}) => {
  const v = { variant: 'primary', type: 'replace', state: 'default', ...p };
  const { label = '저장', busy = '저장 중', done = '저장됨' } = t,
    inline = v.type === 'inline';
  return `<button type="button" ${attrs('button-loading', v, 'ui-button')} data-ui="button-loading" data-busy-label="${busy}" data-done-label="${done}"${v.state === 'loading' ? ' aria-busy="true"' : ''}><span class="ui-button-loading__label">${label}</span><span class="ui-button-loading__busy" aria-hidden="true"><span class="ui-spinner" data-size="s"></span>${inline ? busy : ''}</span><span class="ui-button-loading__done" aria-hidden="true">${icon('check')}${inline ? done : ''}</span></button>`;
};
UI.buttonLoading =
  busyButton; /* other topics may call UI.buttonLoading({ variant, type, state }, { label, busy, done }) */

/* a drawn picture with tones, so that its blurred version reads as a photograph loading */
const photo = () =>
  `<svg class="demo-loading-photo" viewBox="0 0 160 100" preserveAspectRatio="none" aria-hidden="true"><rect data-is="sky" width="160" height="100"/><rect data-is="mass" x="56" y="30" width="48" height="40" rx="4"/></svg>`;
const image = (p: Props) => {
  const v = { state: 'loading', placeholder: 'blur', ...p };
  return `<div ${attrs('progressive-image', v)} role="img" aria-label="${v.state === 'loaded' ? '배치 그림' : '배치 그림, 받는 중'}"><span class="ui-progressive-image__low" aria-hidden="true">${photo()}</span><span class="ui-progressive-image__full" aria-hidden="true">${photo()}</span></div>`;
};

const topBar = (p: Props, at = 60, more = '') => {
  const v = { state: 'loading', tone: 'accent', ...p };
  return `<div ${attrs('top-loading-bar', v)}${more} data-ui="top-loading-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${at}" aria-label="쪽 불러오는 중" style="--_at:${at}%"><span class="ui-top-loading-bar__fill"></span></div>`;
};

const card = () => {
  const it = UI.items.get('card');
  return it ? it.render!({ layout: 'horizontal', state: 'default' }) : '';
};

/* ---------- registry ---------- */

export const loading: Topic = {
  id: 'loading',
  ko: '로딩',
  en: 'Loading',
  group: 'parts',
  note: '기다리는 동안 보여 주는 것',
  items: [
    {
      id: 'spinner',
      ko: '스피너',
      en: 'Spinner',
      also: ['로딩 스피너', '로더', '로딩 인디케이터'],
      keywords: ['빙글빙글 도는 것', '돌아가는 동그라미', '기다리라는 표시', '로딩 원'],
      use: '얼마나 걸릴지 모르는 짧은 기다림에.',
      diff: {
        skeleton: '들어올 모양은 알려 주지 않는다',
        'progress-bar': '얼마나 남았는지 모른다',
      },
      props: { size: ['m', 's', 'l'], label: ['false', 'true'] },
      labels: { label: '글' },
      parts: { 고리: 'ring', 글: 'label' },
      slots: { children: 'label' },
      tokens: ['color/ink', 'type/body', 'type/small', 'space/2', 'radius/pill', 'line/strong'],
      render: (p) => spinner(p),
      stage: () =>
        `<div class="demo-screen demo-loading-panel" data-ui="loading-panel" data-state="loading" data-demo-motion><header>도면<button type="button" class="ui-button" data-variant="ghost" data-size="s" data-icon="only" aria-label="다시 불러오기">${icon('refresh')}</button></header><div class="demo-loading-panel__body" aria-live="polite">${spinner({ label: 'true' })}<ul class="ui-list" data-density="compact" data-ui="pick" data-current="true" hidden>${[
          ['배치도', 'A-001'],
          ['1층 평면도', 'A-101'],
        ]
          .map(
            ([t, m]) =>
              `<li><button type="button" class="ui-list__row" data-pick><span class="ui-list__title">${t}</span><span class="ui-list__meta">${m}</span></button></li>`,
          )
          .join('')}</ul></div></div>`,
    },
    {
      id: 'skeleton',
      ko: '스켈레톤',
      en: 'Skeleton',
      also: ['스켈레톤 UI', '플레이스홀더', '뼈대 화면'],
      keywords: [
        '회색 덩어리',
        '내용 자리에 놓인 회색 막대',
        '빛이 스치고 지나가는 뼈대',
        '글과 그림이 오기 전 모습',
      ],
      use: '내용이 들어올 자리를 미리 보일 때.',
      diff: {
        spinner: '들어올 내용의 모양을 보인다',
        'progressive-image': '그림이 아니라 회색 덩어리',
      },
      props: { shape: ['text', 'block', 'circle'], motion: ['shimmer', 'pulse', 'none'] },
      labels: {
        text: '글 한 줄',
        block: '덩어리',
        circle: '동그라미',
        motion: '움직임',
        shimmer: '빛이 스침',
        pulse: '깜박임',
        none: '가만히',
      },
      slots: {},
      tokens: ['color/skeleton', 'color/skeleton-sweep', 'radius/s', 'radius/pill'],
      wide: true,
      render: (p) => `<span ${attrs('skeleton', p)} role="status" aria-label="불러오는 중"></span>`,
      stage: () =>
        `<div class="demo-loading-skel" data-ui="loading-skeleton" data-state="loading" data-demo-motion><div class="demo-loading-skel__bones" role="status" aria-label="불러오는 중">${bone('block')}<span>${bone('text')}${bone('text')}</span></div><div hidden>${card()}</div>${btn({ size: 's', icon: 'start', glyph: 'download', label: '내용 채우기' })}</div>`,
    },
    {
      id: 'progress-bar',
      ko: '프로그레스 바',
      en: 'Progress bar',
      also: ['진행 막대', '로딩 바', '진행률 표시'],
      keywords: ['차오르는 막대', '몇 퍼센트 됐는지', '올리는 중 막대', '왔다 갔다 하는 줄'],
      use: '얼마나 됐는지 막대로 보일 때.',
      diff: {
        spinner: '얼마나 됐는지 보인다',
        'step-indicator': '끊기지 않고 차오른다',
        'top-loading-bar': '일이 벌어지는 자리에 둔다',
      },
      props: { type: ['determinate', 'indeterminate'], size: ['m', 's'] },
      labels: { determinate: '얼마인지 앎', indeterminate: '얼마인지 모름' },
      parts: { 길: 'track', 채움: 'fill', 이름: 'label', 값: 'value' },
      slots: { children: 'label' },
      tokens: [
        'color/ink',
        'color/ink-3',
        'color/cta',
        'type/label',
        'space/2',
        'radius/pill',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => bar(p, p.type === 'determinate' ? '평면도.pdf' : '서버 답 기다리는 중', 60),
      stage: () =>
        `<div class="demo-loading-stack" data-ui="loading-upload" data-demo-motion>${bar({ type: 'determinate' }, '평면도.pdf 올리는 중', 60)}${bar({ type: 'indeterminate' }, '서버 답 기다리는 중')}${btn({ size: 's', icon: 'start', glyph: 'upload', label: '다시 올리기' })}</div>`,
    },
    {
      id: 'progress-ring',
      ko: '프로그레스 링',
      en: 'Progress ring',
      also: ['원형 프로그레스', '도넛 진행률', '서큘러 프로그레스'],
      keywords: [
        '차오르는 동그란 테',
        '도넛 모양 진행률',
        '원 안에 퍼센트',
        '동그랗게 차는 진행 표시',
      ],
      use: '좁은 자리에서 진행률을 둥글게 보일 때.',
      diff: {
        'progress-bar': '막대 대신 좁은 자리에 둥글게',
        spinner: '돌기만 하지 않고 차오른다',
        gauge: '일이 끝나면 사라진다',
      },
      props: { size: ['m', 's', 'l'], state: ['running', 'done'] },
      labels: { running: '진행 중' },
      parts: { 길: 'track', 채움: 'fill', 값: 'value' },
      tokens: ['color/ink', 'color/cta', 'type/label', 'motion/slow'],
      render: (p) => ring(p, 60, '올리기'),
      stage: () =>
        `<div class="demo-loading-ring" data-ui="loading-ring">${ring({ size: 'l' }, 60, '사진 올리기')}<span class="demo-loading-ring__text"><b>사진 올리는 중</b><span>29 / 48장</span></span>${btn({ variant: 'ghost', icon: 'only', glyph: 'refresh', label: '처음부터 다시 올리기' })}</div>`,
    },
    {
      id: 'step-indicator',
      ko: '스텝 인디케이터',
      en: 'Step indicator',
      also: ['단계 표시', '스테퍼', '프로그레스 스텝'],
      keywords: [
        '번호 동그라미가 줄로 이어짐',
        '1 2 3 단계',
        '지금 몇 단계인지',
        '끝난 단계에 체크',
      ],
      use: '여러 단계 가운데 지금 어디인지 보일 때.',
      diff: {
        'number-stepper': '수를 바꾸지 않고 차례를 보인다',
        'progress-bar': '단계로 끊어서 보인다',
        'checkout-steps': '결제 말고 어느 일에나 쓴다',
      },
      props: { step: ['2', '1', '3'], label: ['true', 'false'] },
      labels: { label: '이름' },
      parts: { 번호: 'marker', 이름: 'label', '잇는 줄': 'connector' },
      tokens: [
        'color/surface',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/cta',
        'color/on-cta',
        'type/label',
        'type/small',
        'space/2',
        'radius/pill',
        'line/hair',
        'motion/fast',
        'motion/slow',
      ],
      wide: true,
      render: (p) => steps(p),
      stage: () =>
        `<div class="demo-loading-steps" data-ui="loading-steps">${steps({ step: '2' })}<div class="demo-loading-steps__foot">${btn({ variant: 'ghost', size: 's', label: '이전' })}<span aria-live="polite">2 / 3 단계</span>${btn({ variant: 'primary', size: 's', label: '다음' })}</div></div>`,
    },
    {
      id: 'button-loading',
      ko: '버튼 로딩',
      en: 'Button loading',
      also: ['로딩 버튼', '버튼 스피너', '처리 중 버튼'],
      keywords: [
        '누르면 버튼 안에서 도는 원',
        '글자 대신 스피너',
        '저장 중 버튼',
        '두 번 못 누르게 막기',
      ],
      use: '누른 버튼이 스스로 기다림을 알릴 때.',
      diff: {
        spinner: '누른 버튼 안에서 돈다',
        'state-loading': '같은 것. 이쪽이 부품이다',
        'optimistic-update': '끝날 때까지 기다리게 한다',
      },
      props: {
        type: ['replace', 'inline'],
        state: ['default', 'loading', 'success'],
        variant: ['primary', 'secondary', 'danger'],
      },
      labels: { replace: '글자 대신', inline: '글자와 함께', loading: '기다림', success: '끝남' },
      parts: {
        글: 'label',
        '도는 고리': 'spinner',
        체크: 'check',
        '기다림 글': 'busy-label',
        '끝남 글': 'done-label',
      },
      slots: { children: 'label', props: ['busy-label', 'done-label'] },
      tokens: ['space/2', 'line/strong', 'motion/fast', 'motion/ease'],
      render: (p) =>
        busyButton(
          p,
          p.variant === 'danger' ? { label: '지우기', busy: '지우는 중', done: '지움' } : {},
        ),
      stage: () =>
        `<div class="demo-loading-form" data-ui="loading-save" data-demo-motion><label class="ui-text-field"><span class="ui-label">이름</span><input class="ui-input" type="text" value="1층 평면도" autocomplete="off"></label><div class="demo-loading-form__foot">${btn({ label: '취소' })}${busyButton({ variant: 'primary' })}</div></div>`,
    },
    {
      id: 'progressive-image',
      ko: '프로그레시브 이미지',
      en: 'Progressive image',
      also: ['블러 업', 'LQIP', '점진적 로딩'],
      keywords: [
        '흐릿하다가 또렷해지는 사진',
        '작은 그림 먼저',
        '그림 자리가 비지 않게',
        '뿌옇게 먼저 뜨는 그림',
      ],
      use: '큰 그림을 흐린 그림부터 보여 줄 때.',
      diff: { skeleton: '회색 대신 흐린 그림을 깐다' },
      props: { state: ['loading', 'loaded'], placeholder: ['blur', 'solid'] },
      labels: {
        loading: '받는 중',
        loaded: '다 받음',
        placeholder: '먼저 까는 것',
        blur: '흐린 그림',
        solid: '바탕색',
      },
      parts: { '흐린 그림': 'placeholder', 원본: 'full-image' },
      /* slots: none; the picture, its placeholder and its alt text are data props */
      slots: {},
      tokens: ['color/hover', 'radius/m', 'motion/slow'],
      wide: true,
      render: (p) => image(p),
      stage: () =>
        `<div class="demo-loading-pi" data-ui="loading-image" data-split="true" data-demo-motion>${image({ state: 'loading' })}<div class="demo-loading-pi__foot"><span aria-live="polite">왼쪽 흐린 그림, 오른쪽 원본</span>${btn({ size: 's', icon: 'start', glyph: 'refresh', label: '불러오기' })}</div></div>`,
    },
    {
      id: 'optimistic-update',
      ko: '낙관적 업데이트',
      en: 'Optimistic update',
      also: ['옵티미스틱 UI', '낙관적 UI', '먼저 반영'],
      kind: 'term',
      keywords: [
        '누르자마자 바로 바뀜',
        '기다리지 않고 먼저 표시',
        '서버 답은 나중에',
        '실패하면 되돌아감',
      ],
      use: '답을 기다리지 않고 화면부터 바꿀 때.',
      diff: { 'button-loading': '기다리게 하지 않는다', spinner: '도는 것 없이 바로 바뀐다' },
      stage: () =>
        `<div class="demo-loading-opt" data-ui="loading-optimistic"><div class="demo-loading-opt__row"><button type="button" class="ui-button demo-loading-opt__like" data-icon="start" aria-pressed="false">${icon('heart')}좋아요<b>${UI.countWords(12)}</b></button><label class="ui-checkbox"><input type="checkbox"><span class="ui-checkbox__box"></span><span>실패하게</span></label></div><ol class="demo-loading-opt__log" aria-live="polite"><li data-state="idle"><b>화면</b><span>누르면 바로 바뀜</span></li><li data-state="idle"><b>서버</b><span>그 뒤에 확인함</span></li></ol></div>`,
    },
    {
      id: 'top-loading-bar',
      ko: '상단 로딩 바',
      en: 'Top loading bar',
      also: ['톱 로딩 바', '페이지 로딩 바', '프로그레스 라인'],
      keywords: [
        '화면 맨 위 가는 줄',
        '쪽이 바뀔 때 지나가는 줄',
        '위에서 가로로 차는 선',
        '주소창 밑 진행 줄',
      ],
      use: '쪽을 옮기는 동안 맨 위에 가는 줄로.',
      diff: {
        'progress-bar': '화면 맨 위에 붙는 가는 줄',
        'scroll-progress': '읽은 양이 아니라 불러오기',
      },
      props: { state: ['loading', 'done'], tone: ['accent', 'ink'] },
      labels: { loading: '불러오는 중', done: '다 불러옴', accent: '강조', ink: '먹' },
      parts: { 채움: 'fill' },
      slots: {},
      tokens: ['color/ink', 'color/cta', 'radius/pill', 'motion/slow', 'motion/ease'],
      wide: true,
      render: (p) => topBar(p, 60, ' data-static'),
      stage: () =>
        `<div class="demo-screen demo-loading-nav" data-ui="pick loading-nav" data-busy="false" data-demo-motion>${topBar({ state: 'loading' }, 62)}<nav class="demo-loading-nav__menu" aria-label="쪽">${[
          ['도면', '도면 12장'],
          ['모형', '모형 3점'],
          ['사진', '사진 48장'],
        ]
          .map(
            ([t, title], i) =>
              `<button type="button" data-pick data-title="${title}"${i === 0 ? ' aria-current="page"' : ''}>${t}</button>`,
          )
          .join(
            '',
          )}</nav><div class="demo-loading-nav__page" aria-live="polite"><b>도면 12장</b><div class="demo-lines"></div></div></div>`,
    },
  ],
};

/* ---------- behaviour of the components ---------- */

/* button-loading: a press starts the wait, then the tick, then the button rests again.
   A project that knows when its own work ends calls el.setState('loading' | 'success' | 'default');
   here the wait is data-wait milliseconds (1400). Every change sends "ui-state". */
UI.part('button-loading', (el) => {
  const name = el.getAttribute('aria-label');
  const set = (s: string) => {
    el.dataset.state = s;
    if (s === 'loading') el.setAttribute('aria-busy', 'true');
    else el.removeAttribute('aria-busy');
    if (s === 'default') {
      if (name) el.setAttribute('aria-label', name);
      else el.removeAttribute('aria-label');
    } else
      el.setAttribute(
        'aria-label',
        s === 'loading' ? el.dataset.busyLabel || '처리 중' : el.dataset.doneLabel || '마침',
      );
    el.dispatchEvent(new CustomEvent('ui-state', { bubbles: true, detail: s }));
  };
  el.setState = set;
  on(el, 'click', () => {
    if (el.dataset.state !== 'default')
      return; /* a waiting button, and a specimen drawn in a state, do not start again */
    const wait = +el.dataset.wait! || 1400;
    set('loading');
    setTimeout(() => set('success'), wait);
    setTimeout(() => set('default'), wait + 1200);
  });
});

/* top-loading-bar: el.start() creeps towards the end without reaching it; el.finish() fills it and lets it fade */
UI.part('top-loading-bar', (el) => {
  let timer = 0,
    at = 0;
  const put = (v: number) => {
    at = v;
    el.style.setProperty('--_at', v + '%');
    el.setAttribute('aria-valuenow', String(Math.round(v)));
  };
  el.start = () => {
    clearInterval(timer);
    el.dataset.state = 'idle';
    put(0);
    void el.offsetWidth; /* lets the fill jump back to the start before it moves again */
    el.dataset.state = 'loading';
    put(12);
    timer = window.setInterval(() => {
      if (!el.isConnected) return clearInterval(timer);
      put(at + (90 - at) * 0.22);
    }, 260);
  };
  el.finish = () => {
    clearInterval(timer);
    put(100);
    el.dataset.state = 'done';
  };
});

/* ---------- behaviour of the samples ---------- */

/* loading-panel: the refresh button shows the spinner for a moment, then the list */
UI.part('loading-panel', (el) => {
  const b = $('header button', el),
    sp = $('.ui-spinner', el),
    list = $('.ui-list', el);
  let t = 0;
  const show = (loaded: boolean) => {
    el.dataset.state = loaded ? 'loaded' : 'loading';
    sp.hidden = loaded;
    list.hidden = !loaded;
  };
  on(b, 'click', () => {
    clearTimeout(t);
    show(false);
    t = window.setTimeout(() => show(true), 1200);
  });
});

/* loading-skeleton: the first press puts the real card in place of its bones; later presses load it again */
UI.part('loading-skeleton', (el) => {
  const bones = $('.demo-loading-skel__bones', el),
    real = bones.nextElementSibling as El,
    b = $(':scope > .ui-button', el);
  let t = 0;
  const show = (loaded: boolean) => {
    el.dataset.state = loaded ? 'loaded' : 'loading';
    bones.hidden = loaded;
    real.hidden = !loaded;
    b.lastChild!.textContent = loaded ? '다시 불러오기' : '내용 채우기';
  };
  on(b, 'click', () => {
    clearTimeout(t);
    if (el.dataset.state === 'loading') return show(true);
    show(false);
    t = window.setTimeout(() => show(true), 1400);
  });
});

/* loading-upload: the button sends the file again, from 0 to 100 */
UI.part('loading-upload', (el) => {
  const first = $('.ui-progress-bar', el),
    p = $('progress', first),
    out = $('output', first),
    label = $('.ui-progress-bar__label', first),
    b = $(':scope > .ui-button', el);
  const hops = [8, 14, 6, 18, 10, 12, 16, 9, 7];
  let t = 0;
  const put = (v: number) => {
    p.value = v;
    out.textContent = v + '%';
    label.textContent = v >= 100 ? '평면도.pdf 올렸습니다' : '평면도.pdf 올리는 중';
  };
  on(b, 'click', () => {
    clearInterval(t);
    let v = 0,
      i = 0;
    put(0);
    t = window.setInterval(() => {
      v = Math.min(100, v + hops[i++ % hops.length]!);
      put(v);
      if (v >= 100 || !el.isConnected) clearInterval(t);
    }, 240);
  });
});

/* loading-ring: the button sends the 48 photographs again; a tick takes the place of the number at the end */
UI.part('loading-ring', (el) => {
  const r = $('.ui-progress-ring', el),
    val = $('.ui-progress-ring__value', el),
    title = $('.demo-loading-ring__text b', el),
    meta = $('.demo-loading-ring__text span', el),
    b = $('button', el),
    total = 48;
  let t = 0;
  const put = (n: number) => {
    const pct = Math.round((n / total) * 100),
      done = n >= total;
    r.style.setProperty('--_at', String(pct));
    r.setAttribute('aria-valuenow', String(pct));
    r.dataset.state = done ? 'done' : 'running';
    val.innerHTML = done ? icon('check') : String(pct);
    title.textContent = done ? '사진을 다 올렸습니다' : '사진 올리는 중';
    meta.textContent = `${n} / ${total}장`;
  };
  on(b, 'click', () => {
    clearInterval(t);
    let n = 0;
    put(0);
    t = window.setInterval(() => {
      n = Math.min(total, n + 2);
      put(n);
      if (n >= total || !el.isConnected) clearInterval(t);
    }, 90);
  });
});

/* loading-steps: the two buttons move through the steps; after the last one everything is done */
UI.part('loading-steps', (el) => {
  const ol = $('.ui-step-indicator', el),
    [prev, next] = $$('.demo-loading-steps__foot button', el) as [El, El],
    out = $('.demo-loading-steps__foot span', el);
  const total = $$('li', ol).length;
  let n = +ol.dataset.step! || 1;
  const sync = () => {
    setStep(ol, n);
    prev.disabled = n <= 1 || n > total;
    next.textContent = n > total ? '처음부터' : n === total ? '제출' : '다음';
    out.textContent = n > total ? '모두 마쳤습니다' : `${n} / ${total} 단계`;
  };
  on(prev, 'click', () => {
    n = Math.max(1, n - 1);
    sync();
  });
  on(next, 'click', () => {
    if (n > total) n = 1;
    else if (++n > total) UI.toast('제출했습니다', { type: 'success' });
    sync();
  });
  sync();
});

/* loading-save: while the button waits, the field it saves cannot be changed */
UI.part('loading-save', (el) => {
  const input = $('input', el);
  on(el, 'ui-state', (e) => {
    input.disabled = e.detail === 'loading';
  });
});

/* loading-image: the button loads the picture again, the blurred version first, then the real one over it */
UI.part('loading-image', (el) => {
  const img = $('.ui-progressive-image', el),
    b = $('button', el),
    out = $('.demo-loading-pi__foot span', el);
  let t = 0;
  on(b, 'click', () => {
    clearTimeout(t);
    el.dataset.split = 'false';
    img.dataset.state = 'loading';
    out.textContent = '흐린 그림 먼저 · 1KB';
    t = window.setTimeout(() => {
      img.dataset.state = 'loaded';
      out.textContent = '원본으로 바뀜 · 420KB';
    }, 1000);
  });
});

/* loading-optimistic: the like shows at once; the answer comes a second later and, if it fails, takes the like back */
UI.part('loading-optimistic', (el) => {
  const like = $('.demo-loading-opt__like', el),
    count = $('b', like),
    fail = $('input', el);
  const [screen, server] = $$('.demo-loading-opt__log li', el) as [El, El];
  const say = (li: El, state: string, html: string) => {
    li.dataset.state = state;
    li.lastElementChild!.innerHTML = html;
  };
  let run = 0,
    n = +($('[aria-hidden]', count) ?? count).textContent;
  const set = (liked: boolean) => {
    like.setAttribute('aria-pressed', String(liked));
    n += liked ? 1 : -1;
    count.innerHTML = UI.countWords(n);
  };
  on(like, 'click', () => {
    const id = ++run,
      liked = like.getAttribute('aria-pressed') !== 'true';
    set(liked);
    say(screen, 'ok', icon('check', 's') + '누르자마자 바뀜');
    say(server, 'wait', '<span class="ui-spinner" data-size="s"></span>확인하는 중');
    setTimeout(() => {
      if (id !== run || !el.isConnected) return;
      if (!fail.checked) return say(server, 'ok', icon('check', 's') + '확인됨');
      set(!liked);
      say(screen, 'fail', icon('undo', 's') + '되돌림');
      say(server, 'fail', icon('close', 's') + '받지 못함');
      UI.toast('반영하지 못했습니다', { type: 'danger' });
    }, 1100);
  });
});

/* loading-nav: choosing a page runs the bar across the top; the page changes when it arrives */
UI.part('loading-nav', (el) => {
  const bar = $('.ui-top-loading-bar', el),
    title = $('.demo-loading-nav__page b', el);
  let t = 0;
  on(el, 'click', (e) => {
    const it = e.target.closest('[data-pick]');
    if (!it || !bar.start) return;
    clearTimeout(t);
    el.dataset.busy = 'true';
    bar.start();
    t = window.setTimeout(() => {
      title.textContent = it.dataset.title;
      el.dataset.busy = 'false';
      bar.finish();
    }, 1300);
  });
});
