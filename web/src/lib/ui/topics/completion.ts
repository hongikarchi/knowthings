/* Topic: 완료와 성공 (Completion). Registry and behaviour; the look is in completion.css.
   The look of finishing is calm: a check in the ok colour with its words, a struck-through line,
   a count beside a short bar. Nothing celebrates on its own; the confetti only answers a press. */
import { UI, type Topic, type Props } from '../ui';

const { icon, attrs, esc, $, $$, on } = UI;
const btn = UI.button;

const check = (p: Props, word = '제출했습니다') =>
  `<span ${attrs('success-check', p)} role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" pathLength="100"/><path d="m7.5 12.5 3 3 6-6.5" pathLength="100"/></svg>${word ? `<span>${word}</span>` : ''}</span>`;

const successScreen = (p: Props) =>
  `<div ${attrs('success-screen', p)} role="status">${check({ motion: 'draw', size: 'l' }, '')}<p class="ui-success-screen__title">${p.type === 'done' ? '제출을 마쳤습니다' : '접수했습니다'}</p><p class="ui-success-screen__text">접수 번호 <span class="ui-mono">0412</span></p><div class="ui-success-screen__foot">${btn({ size: 's', label: '접수증 보기' })}${btn({ size: 's', variant: 'primary', label: '목록으로' })}</div></div>`;

const saved = (p: Props) =>
  `<span ${attrs('saved-indicator', p)} role="status">${({ saved: icon('check', 's') + '저장됨', saving: '<i class="ui-saved-indicator__spin" aria-hidden="true"></i>저장 중', unsaved: '<i class="ui-saved-indicator__dot" aria-hidden="true"></i>바뀐 내용 있음' } as Record<string, string>)[p.state]}</span>`;

const doneButton = (p: Props, label = '완료로 표시') =>
  `<button type="button" ${attrs('done-button', p, 'ui-button')} data-size="s" aria-pressed="${p.done === 'true'}">${icon('check')}<span data-off>${label}</span><span data-on>완료함</span></button>`;

const task = (t: string, done: boolean, meta = '') =>
  `<label ${attrs('strikethrough-done', { done: String(done) })}><span class="ui-checkbox" data-ui="checkbox" data-checked="${done}"><input type="checkbox"${done ? ' checked' : ''}><span class="ui-checkbox__box"></span></span><span class="ui-strikethrough-done__text">${t}</span>${meta ? `<span class="ui-strikethrough-done__meta ui-tabular">${meta}</span>` : ''}</label>`;

const meter = (p: Props, done = 3, all = 5, title = '오늘 할 일') =>
  `<div ${attrs('completion-meter', p)} role="meter" aria-valuemin="0" aria-valuemax="${all}" aria-valuenow="${done}" aria-label="${title}" style="--_at:${Math.round((done / all) * 100)}%"><b>${title}</b><span class="ui-completion-meter__count ui-tabular">${done}/${all}</span><span class="ui-completion-meter__bar"></span></div>`;

const badge = (p: Props, name = '첫 제출', glyph = 'award') =>
  `<button type="button" ${attrs('achievement-badge', p)} aria-label="${name}${p.state === 'locked' ? ', 아직 못 받음' : ''}"><span class="ui-achievement-badge__medal">${icon(p.state === 'locked' ? 'lock' : glyph)}</span><span class="ui-achievement-badge__name">${name}</span></button>`;

const receipt = (p: Props) =>
  `<div ${attrs('receipt-summary', p)}><header><b>${p.status === 'received' ? '접수 완료' : '접수 대기'}</b>${UI.tag(p.status === 'received' ? 'ok' : 'warn', p.status === 'received' ? '접수됨' : '확인 중')}</header><dl><div><dt>접수 번호</dt><dd class="ui-mono">0412<button type="button" class="ui-receipt-summary__copy" aria-label="접수 번호 복사" data-ui="completion-copy" data-copy-text="0412">${icon('copy')}</button></dd></div><div><dt>제출물</dt><dd>패널 2장, 설명서 1부</dd></div><div><dt>접수 시각</dt><dd class="ui-tabular">12.10 16:42</dd></div></dl></div>`;

/* how far a still piece of paper has flown, so the pieces fill the burst and do not stand in a ring */
const reach = [1, 0.45, 0.8, 0.65];

export const completion: Topic = {
  id: 'completion',
  ko: '완료와 성공',
  en: 'Completion',
  group: 'parts',
  note: '일이 끝났음을 알리는 것',
  items: [
    {
      id: 'success-check',
      ko: '성공 체크',
      en: 'Success check',
      also: ['체크 애니메이션', '완료 체크', '성공 아이콘'],
      keywords: ['동그라미 안에 그려지는 체크', '초록 체크 표시', '됐다는 표시'],
      use: '방금 한 일이 끝났음을 그 자리에서 보일 때.',
      diff: { toast: '누른 자리에서 알린다', 'state-success': '버튼 밖, 결과 자리에' },
      props: { motion: ['draw', 'none'], size: ['m', 'l'] },
      labels: { draw: '그려짐', none: '그대로' },
      parts: { 원: 'ring', 체크: 'check', 낱말: 'label' },
      tokens: [
        'color/ink',
        'color/ok',
        'color/ok-subtle',
        'type/title',
        'space/2',
        'space/3',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => check(p),
      stage: () =>
        `<div class="demo-done-stack" data-ui="done-check" data-demo-motion><div class="demo-done-slot" data-slot>${check({ motion: 'none', size: 'm' })}</div>${btn({ variant: 'primary', size: 's', label: '다시 제출' })}</div>`,
    },
    {
      id: 'success-screen',
      ko: '완료 화면',
      en: 'Success screen',
      also: ['완료 페이지', '성공 화면', '접수 완료 화면'],
      keywords: ['다 끝났다는 한 화면', '가운데 큰 체크와 한 줄', '다음에 갈 곳 버튼'],
      use: '긴 일을 마친 뒤 결과와 다음 길을 보일 때.',
      diff: { 'success-check': '한 화면을 차지한다', toast: '닫을 때까지 남는다' },
      props: { type: ['done', 'received'] },
      labels: { done: '마침', received: '접수' },
      parts: { 체크: 'check', 제목: 'title', 곁글: 'text', '다음 길': 'next-actions' },
      tokens: ['color/ink-3', 'type/title', 'space/1', 'space/2', 'space/4'],
      wide: true,
      render: (p) => successScreen(p),
      stage: () =>
        `<div class="demo-screen demo-done-flow" data-ui="done-flow"><div class="demo-done-form" data-step="form"><b>제출 확인</b><span>패널 2장 · 설명서 1부</span>${btn({ variant: 'primary', size: 's', label: '제출' })}</div></div>`,
    },
    {
      id: 'confetti',
      ko: '콘페티',
      en: 'Confetti',
      also: ['축하 효과', '종이 가루', '폭죽 효과'],
      keywords: ['종이 조각이 터져 흩날림', '축하할 때 뿌려지는 것', '마감 축하'],
      use: '드문 큰 일을 마쳤을 때 한 번만.',
      diff: { 'success-check': '알림이 아니라 축하', 'achievement-badge': '남지 않고 흩어진다' },
      props: { amount: ['few', 'many'] },
      labels: { few: '조금', many: '많이' },
      parts: { 조각: 'piece' },
      tokens: ['color/ink', 'color/ink-3', 'color/line-control', 'radius/pill'],
      render: (p) =>
        `<span ${attrs('confetti', p)} aria-hidden="true" data-static>${Array.from({ length: p.amount === 'many' ? 18 : 9 }, (_, i) => `<i style="--_x:${Math.round(Math.cos(i * 2.4) * 46 * reach[i % 4]!)}px;--_y:${Math.round(Math.sin(i * 2.4) * 26 * reach[i % 4]!)}px;--_r:${i * 40}deg" data-k="${i % 3}"></i>`).join('')}</span>`,
      stage: () =>
        `<div class="demo-done-confetti" data-ui="done-confetti" data-demo-motion><span class="demo-done-confetti__at">${btn({ variant: 'primary', icon: 'start', glyph: 'flag', label: '마감 완료' })}</span><span class="demo-done-hint">한 해의 마지막 제출</span></div>`,
    },
    {
      id: 'saved-indicator',
      ko: '저장 표시',
      en: 'Saved indicator',
      also: ['자동 저장 표시', '저장됨 표시', '저장 상태'],
      keywords: ['구석의 저장됨 글자', '쓰면 저장 중으로 바뀜', '따로 저장 안 눌러도 됨'],
      use: '저절로 저장될 때 지금 상태를 조용히 보일 때.',
      diff: { toast: '자리를 지키며 조용히 바뀐다', 'status-dot': '저장 하나만 말한다' },
      props: { state: ['saved', 'saving', 'unsaved'] },
      labels: { saved: '저장됨', saving: '저장 중', unsaved: '안 저장됨' },
      tokens: ['color/ink', 'color/ink-3', 'color/ok', 'type/label', 'radius/pill'],
      render: (p) => saved(p),
      stage: () =>
        `<div class="demo-screen demo-done-editor" data-ui="done-autosave"><header><b>설계 설명</b>${saved({ state: 'saved' })}</header><textarea aria-label="설계 설명">대지는 남쪽으로 완만하게 내려간다.</textarea></div>`,
    },
    {
      id: 'done-button',
      ko: '완료 버튼',
      en: 'Done button',
      also: ['완료로 표시', '마크 애즈 던', '끝냄 버튼'],
      keywords: ['누르면 완료함으로 바뀌는 버튼', '체크가 붙는 버튼', '할 일을 끝냄으로'],
      use: '한 일을 끝났다고 표시하고 되돌릴 수도 있을 때.',
      diff: { checkbox: '글과 함께 버튼으로', 'state-success': '눌러 둔 채 남는다' },
      props: { done: ['false', 'true'] },
      labels: { false: '안 함', true: '완료함' },
      tokens: ['color/press', 'color/ink-3', 'color/line-control', 'color/ok'],
      render: (p) => doneButton(p),
      stage: () =>
        `<div class="ui-card demo-done-task" data-ui="done-task"><span class="demo-done-task__body"><b>단면도 검토</b><span>12.10 · 김설계</span></span>${doneButton({ done: 'false' })}</div>`,
    },
    {
      id: 'strikethrough-done',
      ko: '취소선 완료',
      en: 'Strikethrough done',
      also: ['완료 취소선', '줄 긋기', '체크하면 줄'],
      keywords: ['끝낸 일에 가로줄', '체크하면 글자가 흐려짐', '할 일 목록에서 지운 것처럼'],
      use: '할 일 목록에서 끝낸 일을 지운 듯 보일 때.',
      diff: { checkbox: '글에 줄이 그어진다', checklist: '목록이 아니라 한 줄의 모습' },
      props: { done: ['true', 'false'] },
      labels: { true: '끝냄', false: '남음' },
      parts: { 체크: 'checkbox', 글: 'label' },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'type/small',
        'space/2',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      render: (p) => task('모형 사진 찍기', p.done === 'true', '12.10'),
      stage: () =>
        `<div class="demo-done-list">${task('배치도 고치기', true, '09:30')}${task('모형 사진 찍기', false, '14:00')}${task('패널 출력', false, '17:00')}</div>`,
    },
    {
      id: 'completion-meter',
      ko: '완료 비율',
      en: 'Completion meter',
      also: ['진척률', '진행 막대', '달성률'],
      keywords: ['3/5 숫자와 짧은 막대', '오늘 한 만큼 차는 막대', '얼마나 끝냈나'],
      use: '할 일 가운데 몇 개를 끝냈는지 보일 때.',
      diff: { 'progress-bar': '기다림이 아니라 한 일의 수', gauge: '한도가 아니라 할 일' },
      props: { state: ['some', 'all'] },
      labels: { some: '일부', all: '다 끝냄' },
      parts: { 이름: 'title', 수: 'count', 막대: 'bar' },
      /* the count and the bar are drawn from the two numbers, which are data props */
      slots: { children: 'title' },
      tokens: [
        'color/ink-3',
        'color/cta',
        'color/ok',
        'type/body',
        'type/small',
        'space/2',
        'radius/pill',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => meter(p, p.state === 'all' ? 5 : 3),
      stage: () =>
        `<div class="demo-done-meter" data-ui="done-meter">${meter({ state: 'some' }, 1, 2)}<div class="demo-done-list">${task('배치도 고치기', true)}${task('모형 사진 찍기', false)}</div></div>`,
    },
    {
      id: 'achievement-badge',
      ko: '성취 배지',
      en: 'Achievement badge',
      also: ['업적', '메달', '트로피'],
      keywords: ['동그란 메달 아이콘', '해낸 일에 주는 표', '잠긴 것과 받은 것'],
      use: '쌓아 온 일을 기념 표로 남길 때.',
      diff: { badge: '수가 아니라 해낸 일', tag: '모아 두는 기념' },
      props: { state: ['earned', 'locked'] },
      labels: { earned: '받음', locked: '아직' },
      parts: { 메달: 'medal', 이름: 'name' },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line-control',
        'color/cta',
        'color/on-cta',
        'type/small',
        'space/2',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => badge(p),
      stage: () =>
        `<div class="demo-done-badges" data-ui="done-badges">${badge({ state: 'earned' }, '첫 제출', 'flag')}${badge({ state: 'earned' }, '열 장 출력', 'file-text')}${badge({ state: 'locked' }, '한 달 개근', 'trophy').replace('<button', '<button data-earn="trophy"')}</div>`,
    },
    {
      id: 'receipt-summary',
      ko: '접수 요약',
      en: 'Receipt summary',
      also: ['영수증', '접수증', '요약 카드'],
      keywords: ['접수 번호가 적힌 카드', '무엇을 언제 냈나', '영수증처럼 줄줄이'],
      use: '끝난 일의 번호와 내용을 남겨 보일 때.',
      diff: { 'success-screen': '끝난 뒤 다시 보는 기록', card: '이름과 값이 줄로' },
      props: { status: ['received', 'pending'] },
      labels: { received: '접수됨', pending: '확인 중' },
      parts: { 머리: 'header', 번호: 'number', 줄: 'row', 복사: 'copy-button' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/ok',
        'type/body',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'size/row',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => receipt(p),
      /* the cell shows a piece: the head, the number and what was handed in */
      stage: (p) => receipt(p).replace(/<div><dt>접수 시각.*?<\/div>/, ''),
    },
  ],
};

/* done-check (sample): it rests on the finished check; a press clears it and draws it once more */
UI.part('done-check', (el) => {
  const slot = $('[data-slot]', el),
    b = $('.ui-button', el);
  on(b, 'click', () => {
    slot.innerHTML = '';
    void slot.offsetWidth;
    slot.innerHTML = check({ motion: 'draw', size: 'm' });
  });
});

/* done-flow (sample): submit, then the success screen; its button goes back */
UI.part('done-flow', (el) => {
  const form = el.innerHTML;
  on(el, 'click', (e) => {
    const b = e.target.closest('.ui-button');
    if (!b) return;
    if (b.textContent === '제출') {
      el.innerHTML = successScreen({ type: 'done' });
      $('[data-variant="primary"]', el).focus();
    } else if (b.textContent === '목록으로') {
      el.innerHTML = form;
      $('.ui-button', el).focus();
    } else UI.toast('접수증을 엽니다');
  });
});

/* done-confetti (sample): one burst of paper from the button, then nothing */
UI.part('done-confetti', (el) => {
  const at = $('.demo-done-confetti__at', el);
  on($('.ui-button', el), 'click', () => {
    $$('.ui-confetti', at).forEach((x) => x.remove());
    const c = document.createElement('span');
    c.className = 'ui-confetti';
    c.dataset.amount = 'many';
    c.setAttribute('aria-hidden', 'true');
    c.innerHTML = Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2 + Math.random() * 0.3,
        r = 2.2 + Math.random() * 2.2;
      return `<i style="--_x:${(Math.cos(a) * r * 1.6).toFixed(2)}rem;--_y:${(Math.sin(a) * r * 0.7 - 1).toFixed(2)}rem;--_r:${Math.round(Math.random() * 540 - 270)}deg;animation-delay:${Math.round(Math.random() * 80)}ms" data-k="${i % 3}"></i>`;
    }).join('');
    at.append(c);
    setTimeout(() => c.remove(), 1600);
  });
});

/* done-autosave (sample): typing marks the text unsaved; a pause saves it */
UI.part('done-autosave', (el) => {
  const area = $('textarea', el);
  let t1 = 0,
    t2 = 0;
  const set = (s: string) => {
    $('.ui-saved-indicator', el).outerHTML = saved({ state: s });
  };
  const now = () => $('.ui-saved-indicator', el);
  on(area, 'input', () => {
    clearTimeout(t1);
    clearTimeout(t2);
    if (now().dataset.state !== 'unsaved') set('unsaved');
    t1 = window.setTimeout(() => {
      set('saving');
      t2 = window.setTimeout(() => set('saved'), 900);
    }, 800);
  });
});

/* done-task (sample): the button marks the task done and back */
UI.part('done-task', (el) => {
  const b = $('.ui-done-button', el);
  on(b, 'click', () => {
    const done = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(done));
    b.dataset.done = String(done);
    el.toggleAttribute('data-done', done);
  });
});

/* strikethrough-done keeps its data-done in step with its checkbox */
on(document, 'change', (e) => {
  const row = e.target.closest && e.target.closest('.ui-strikethrough-done');
  if (row) row.dataset.done = String(e.target.checked);
});

/* done-meter (sample): the count and the bar follow the boxes */
UI.part('done-meter', (el) => {
  const m = $('.ui-completion-meter', el),
    boxes = $$('input[type=checkbox]', el);
  const sync = () => {
    const n = boxes.filter((x) => x.checked).length;
    m.setAttribute('aria-valuenow', n as any);
    m.style.setProperty('--_at', Math.round((n / boxes.length) * 100) + '%');
    m.dataset.state = n === boxes.length ? 'all' : 'some';
    $('.ui-completion-meter__count', m).textContent = `${n}/${boxes.length}`;
  };
  boxes.forEach((x) => on(x, 'change', sync));
  sync();
});

/* done-badges (sample): a locked badge is earned when pressed, once */
UI.part('done-badges', (el) => {
  on(el, 'click', (e) => {
    const b = e.target.closest('.ui-achievement-badge');
    if (!b) return;
    const name = $('.ui-achievement-badge__name', b).textContent;
    if (b.dataset.state === 'locked' && b.dataset.earn) {
      b.dataset.state = 'earned';
      b.dataset.new = '';
      $('.ui-achievement-badge__medal', b).innerHTML = icon(b.dataset.earn);
      b.setAttribute('aria-label', name);
      UI.toast(`배지를 받았습니다: ${name}`, { type: 'success' });
    } else UI.toast(`${name} 배지`);
  });
});

/* completion-copy: copies the number beside it and shows a tick for a moment */
UI.part('completion-copy', (el) => {
  on(el, 'click', () => {
    try {
      if (navigator.clipboard) navigator.clipboard.writeText(el.dataset.copyText!).catch(() => {});
    } catch (err) {
      /* not allowed here */
    }
    el.innerHTML = icon('check');
    el.dataset.done = '';
    setTimeout(() => {
      el.innerHTML = icon('copy');
      delete el.dataset.done;
    }, 1200);
  });
});
void esc;
