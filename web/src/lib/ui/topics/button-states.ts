/* Topic: 버튼 상태 (Button states). Vocabulary: the states one button goes through.
   Every sample draws the real button (UI.button from basics, UI.buttonLoading from loading) twice:
   once forced into the state (data-state, the specimen; inert so the pointer cannot change it) and
   once live, with a line under it that says which state the live button is in right now.
   The forced and the live state share one CSS rule (basics.css, loading.css, button-states.css). */
import { UI, type Topic, type Props } from '../ui';

const { $, $$, on } = UI;
const btn = (p: Props) => UI.button(p);
const busy = (p: Props, t: Props) =>
  UI.buttonLoading ? UI.buttonLoading(p, t) : UI.button({ variant: p.variant, label: t.label });
const live = (html: string, extra = '') =>
  html.replace('<button', `<button data-live${extra ? ' ' + extra : ''}`);
const forced = (html: string) => html.replace('<button', '<button inert tabindex="-1"');
const words: Record<string, string> = {
  primary: '저장',
  secondary: '취소',
  ghost: '건너뛰기',
  danger: '지우기',
  'danger-filled': '지우기',
};
const variants = { variant: ['primary', 'secondary', 'ghost', 'danger', 'danger-filled'] };

/* the drawn state on the left, the live button on the right */
const pair = (drawn: string, name: string, liveHtml: string, before = '') =>
  `<div class="demo-bs" data-ui="button-states-watch">
      <div class="demo-bs__col">${forced(drawn)}<span class="demo-bs__cap">그려 둔 상태 · ${name}</span></div>
      <div class="demo-bs__col">${before}${liveHtml}<span class="demo-bs__cap">직접 눌러 보기 · <span data-now>기본</span></span></div>
    </div>`;

export const buttonStates: Topic = {
  id: 'button-states',
  ko: '버튼 상태',
  en: 'Button states',
  group: 'parts',
  kind: 'term',
  note: '버튼 하나가 거치는 모습들',
  items: [
    {
      id: 'state-default',
      ko: '기본 상태',
      en: 'Default',
      also: ['보통 상태', '평소', 'enabled'],
      keywords: ['아무것도 안 할 때의 버튼', '평소 모습', '누를 수 있는 상태'],
      use: '아무 일도 없을 때 버튼의 모습.',
      diff: { 'state-disabled': '누를 수 있다' },
      props: variants,
      labels: { danger: '위험', 'danger-filled': '위험 (채움)' },
      tokens: [],
      render: (p) => btn({ variant: p.variant, label: words[p.variant] }),
      stage: () =>
        pair(
          btn({ variant: 'primary', label: '저장' }),
          '기본',
          live(
            btn({ variant: 'primary', label: '저장' }),
            'data-toast="저장했습니다" data-toast-type="success"',
          ),
        ),
    },
    {
      id: 'state-hover',
      ko: '호버',
      en: 'Hover',
      also: ['마우스 오버', '올림 상태', '롤오버'],
      keywords: ['마우스를 올리면 바탕이 짙어짐', '포인터가 올라간 버튼', '올려 두었을 때'],
      use: '포인터가 올라와 누를 수 있다고 알릴 때.',
      diff: { 'state-focus': '포인터로 온 것', tooltip: '버튼 자체가 바뀐다' },
      props: variants,
      labels: { danger: '위험', 'danger-filled': '위험 (채움)' },
      tokens: ['color/hover', 'color/cta-hover'],
      render: (p) => btn({ variant: p.variant, state: 'hover', label: words[p.variant] }),
      stage: () =>
        pair(btn({ state: 'hover', label: '열기' }), '올림', live(btn({ label: '열기' }))),
    },
    {
      id: 'state-pressed',
      ko: '눌림',
      en: 'Pressed',
      also: ['액티브', 'active', '누른 상태'],
      keywords: ['누르고 있는 동안 더 짙어짐', '손가락이 닿은 순간', '꾹 누른 버튼'],
      use: '누르는 그 순간을 손에 느끼게 할 때.',
      diff: { 'state-selected': '손을 떼면 풀린다', 'state-hover': '누르는 동안만' },
      props: variants,
      labels: { danger: '위험', 'danger-filled': '위험 (채움)' },
      tokens: ['color/press'],
      render: (p) => btn({ variant: p.variant, state: 'pressed', label: words[p.variant] }),
      stage: () =>
        pair(btn({ state: 'pressed', label: '열기' }), '누름', live(btn({ label: '열기' }))),
    },
    {
      id: 'state-focus',
      ko: '포커스',
      en: 'Focus',
      also: ['초점', '포커스 링', 'focus visible'],
      keywords: ['Tab 키로 오면 둘레에 테', '키보드로 고른 버튼', '버튼 둘레의 색 테두리'],
      use: '키보드로 지금 어디 있는지 보일 때.',
      diff: { 'state-hover': '키보드로 온 것', 'state-selected': '잠시 머문 곳일 뿐' },
      props: variants,
      labels: { danger: '위험', 'danger-filled': '위험 (채움)' },
      tokens: ['color/focus'],
      render: (p) => btn({ variant: p.variant, state: 'focus', label: words[p.variant] }),
      stage: () =>
        pair(btn({ state: 'focus', label: '열기' }), '초점', live(btn({ label: '열기' }))),
    },
    {
      id: 'state-disabled',
      ko: '비활성',
      en: 'Disabled',
      also: ['디세이블', '꺼진 버튼', '흐린 버튼'],
      keywords: ['흐려서 못 누르는 버튼', '조건이 차야 켜지는 버튼', '회색 버튼'],
      use: '조건이 안 차서 아직 누를 수 없을 때.',
      diff: { 'state-loading': '기다림이 아니라 못 누름', 'state-default': '누를 수 없다' },
      props: variants,
      labels: { danger: '위험', 'danger-filled': '위험 (채움)' },
      tokens: [],
      render: (p) => btn({ variant: p.variant, state: 'disabled', label: words[p.variant] }),
      stage: () =>
        pair(
          btn({ variant: 'primary', state: 'disabled', label: '제출' }),
          '끔',
          live(
            btn({ variant: 'primary', state: 'disabled', label: '제출' }),
            'data-toast="제출했습니다" data-toast-type="success"',
          ),
          `<label class="ui-checkbox" data-bs-gate><input type="checkbox"><span class="ui-checkbox__box"></span><span>다 읽었습니다</span></label>`,
        ),
    },
    {
      id: 'state-loading',
      ko: '로딩',
      en: 'Loading',
      also: ['처리 중', '기다림', 'busy'],
      keywords: ['누르면 안에서 도는 원', '저장 중이라고 바뀜', '두 번 못 누르게 막음'],
      use: '누른 일이 끝날 때까지 기다리게 할 때.',
      diff: { 'button-loading': '같은 것. 저쪽이 부품', 'state-disabled': '곧 끝나고 다시 켜진다' },
      props: { variant: ['primary', 'secondary'] },
      tokens: [],
      render: (p) =>
        busy(
          { variant: p.variant, type: 'inline', state: 'loading' },
          { label: '저장', busy: '저장 중', done: '저장됨' },
        ),
      stage: () =>
        pair(
          busy(
            { variant: 'primary', type: 'inline', state: 'loading' },
            { label: '저장', busy: '저장 중', done: '저장됨' },
          ),
          '기다림',
          live(
            busy(
              { variant: 'primary', type: 'inline' },
              { label: '저장', busy: '저장 중', done: '저장됨' },
            ),
          ),
        ),
    },
    {
      id: 'state-selected',
      ko: '선택됨',
      en: 'Selected',
      also: ['토글 켬', '눌려 있는 상태', 'pressed toggle'],
      keywords: ['눌린 채 남아 있는 버튼', '켜 두면 바탕이 짙고 글자가 굵음', '도구 켜고 끄기'],
      use: '켜고 끄는 버튼이 켜져 있을 때.',
      diff: { 'state-pressed': '손을 떼도 남는다', 'segmented-control': '하나씩 따로 켜고 끈다' },
      parts: { '눌린 바탕': 'pressed-ground' },
      tokens: ['color/selected'],
      stage: () =>
        pair(
          btn({ icon: 'start', glyph: 'grid', label: '격자' }).replace(
            'class="ui-button"',
            'class="ui-button ui-state-selected" data-state="selected" aria-pressed="true"',
          ),
          '선택',
          live(
            btn({ icon: 'start', glyph: 'pin', label: '스냅' }).replace(
              'class="ui-button"',
              'class="ui-button ui-state-selected"',
            ),
            'data-toggle aria-pressed="false"',
          ),
        ),
    },
    {
      id: 'state-success',
      ko: '성공',
      en: 'Success',
      also: ['완료 상태', '체크 표시', 'done'],
      keywords: ['누른 뒤 체크로 바뀜', '복사함이라고 잠깐 바뀜', '끝났다고 버튼이 알림'],
      use: '누른 일이 끝났음을 버튼 자리에서 알릴 때.',
      diff: { toast: '버튼 자리에서 알린다', 'state-loading': '기다림 다음에 온다' },
      props: { variant: ['secondary', 'primary'] },
      tokens: ['color/ok', 'color/ok-subtle'],
      render: (p) =>
        busy(
          { variant: p.variant, type: 'inline', state: 'success' },
          { label: '복사', busy: '복사 중', done: '복사함' },
        ),
      stage: () =>
        pair(
          busy(
            { variant: 'secondary', type: 'inline', state: 'success' },
            { label: '복사', busy: '복사 중', done: '복사함' },
          ),
          '성공',
          live(
            busy(
              { variant: 'secondary', type: 'inline' },
              { label: '복사', busy: '복사 중', done: '복사함' },
            ),
          ),
        ),
    },
    {
      id: 'state-destructive',
      ko: '위험 버튼',
      en: 'Destructive',
      also: ['삭제 버튼', '데인저', '빨간 버튼'],
      keywords: ['빨간 글자 버튼', '지우기 버튼', '되돌릴 수 없는 일'],
      use: '지우기처럼 되돌리기 어려운 일을 할 때. 조용하게 둔다: 글자만 빨갛고 테두리는 보통이다. 빨갛게 채운 버튼(danger-filled)은 정말 지울지 되묻는 마지막 확인에서만 쓴다.',
      diff: { button: '버튼의 위험 종류', 'alert-dialog': '누르면 되묻기도 한다' },
      props: { state: ['default', 'hover', 'focus', 'disabled'] },
      tokens: ['color/danger'],
      render: (p) =>
        btn({ variant: 'danger', state: p.state, icon: 'start', glyph: 'trash', label: '지우기' }),
      stage: () =>
        pair(
          btn({ variant: 'danger', icon: 'start', glyph: 'trash', label: '지우기' }),
          '위험',
          live(
            btn({ variant: 'danger', icon: 'start', glyph: 'trash', label: '지우기' }),
            'data-snackbar="도면 1장을 지웠습니다" data-snackbar-action="되돌리기" data-snackbar-done="되돌렸습니다"',
          ),
        ),
    },
  ],
};

/* button-states-watch (sample only): writes which state the live button is in, as it changes */
UI.part('button-states-watch', (el) => {
  const b = $('[data-live]', el),
    now = $('[data-now]', el),
    gate = $('[data-bs-gate] input', el);
  if (!b || !now) return;
  let over = false,
    down = false;
  const say = () => {
    const s = b.dataset.state;
    let w;
    if (b.disabled) w = '끔';
    else if (s === 'loading' || b.getAttribute('aria-busy') === 'true') w = '기다림';
    else if (s === 'success') w = '성공';
    else {
      const l = [];
      if (b.getAttribute('aria-pressed') === 'true') l.push('선택');
      if (down) l.push('누름');
      else if (over) l.push('올림');
      if (document.activeElement === b && b.matches(':focus-visible')) l.push('초점');
      w = l.join(' · ') || '기본';
    }
    now.textContent = w;
  };
  on(b, 'pointerenter', () => {
    over = true;
    say();
  });
  on(b, 'pointerleave', () => {
    over = false;
    down = false;
    say();
  });
  on(b, 'pointerdown', () => {
    down = true;
    say();
  });
  on(document, 'pointerup', () => {
    if (down) {
      down = false;
      say();
    }
  });
  on(b, 'keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      down = true;
      say();
    }
  });
  on(b, 'keyup', () => {
    down = false;
    say();
  });
  on(b, 'focus', () => setTimeout(say));
  on(b, 'blur', say);
  new MutationObserver(say).observe(b, {
    attributes: true,
    attributeFilter: ['disabled', 'aria-pressed', 'aria-busy', 'data-state'],
  });
  if (gate)
    on(gate, 'change', () => {
      b.disabled = !gate.checked;
      b.removeAttribute('data-state');
    });
  say();
});
