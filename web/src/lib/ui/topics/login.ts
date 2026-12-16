/* Topic: 로그인 (Login). Registry and behaviour; the look is in login.css.
   The pieces of a sign-in or sign-up screen. Fields borrow the atoms of the Form topic and the
   message line of Feedback; nothing here names a brand: another account is a letter in a circle. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, esc, $, $$, on } = UI;

const MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const off = (p: Props) => (p.state === 'disabled' ? ' disabled' : '');
const warn = (text: string) => icon('alert', 's') + esc(text);

/* ---------- login form ---------- */

const CHECK: Record<string, (v: string) => string> = {
  mail: (v) => {
    v = v.trim();
    return !v
      ? '메일을 적어 주세요'
      : !v.includes('@')
        ? '@가 빠졌습니다'
        : !MAIL.test(v)
          ? '주소를 마저 적어 주세요'
          : '';
  },
  password: (v) => (!v ? '비밀번호를 적어 주세요' : v.length < 8 ? '8자 이상 적어 주세요' : ''),
};
const loginForm = (p: Props) => {
  const id = UI.uid('login'),
    err = p.state === 'error',
    compact = p.density === 'compact';
  const field = (key: string, label: string, type: string, hint: string, value: string) => {
    const said = err ? CHECK[key]!(value) : '';
    return `<div class="ui-login-form__field"><label class="ui-label ui-login-form__label" for="${id}-${key}">${label}</label><input class="ui-input ui-login-form__input" id="${id}-${key}" name="${key}" type="${type}" placeholder="${compact ? label : hint}" value="${value}" autocomplete="off" spellcheck="false" aria-describedby="${id}-${key}-say"${said ? ' aria-invalid="true"' : ''}><span class="ui-inline-error ui-login-form__error" id="${id}-${key}-say" data-type="error" aria-live="polite"${said ? '' : ' hidden'}>${said ? warn(said) : ''}</span></div>`;
  };
  return `<form ${attrs('login-form', p)} data-ui="login-form" novalidate>${field('mail', '메일', 'email', 'name@example.com', err ? 'name.example' : '')}${field('password', '비밀번호', 'password', '8자 이상', '')}<button type="submit" class="ui-button ui-login-form__submit" data-variant="primary">로그인</button></form>`;
};

/* ---------- single-column frame ---------- */

/* the specimen: the frame at a fifth of its size with the sign-in sample in it (a title, the login form, a line to
   sign up). It is a picture of the screen, so it takes no presses (inert); the live frame is SingleColumnFrame. */
const signIn = () =>
  `<h1 class="ui-single-column-frame__heading">로그인</h1>${loginForm({ density: 'compact', state: 'default' })}<p class="ui-single-column-frame__foot">처음이면 <a href="#" class="ui-link" data-type="inline">가입하기</a></p>`;
const singleColumnFrame = (p: Props) =>
  `<div ${attrs('single-column-frame', p)} data-static inert><main class="ui-single-column-frame__column">${signIn()}</main></div>`;

/* ---------- social login ---------- */

const social = (p: Props, mark = 'a') => {
  const name = mark.toUpperCase(),
    icons = p.layout === 'icons',
    busy = p.state === 'connecting';
  return `<button type="button" ${attrs('social-login', p, 'ui-button')} data-mark="${mark}"${icons ? ` aria-label="${name} 계정으로 계속"` : ''}${busy ? ' aria-busy="true"' : ''}${off(p)}><span class="ui-social-login__mark" aria-hidden="true">${name}</span>${icons ? '' : `<span class="ui-social-login__label">${busy ? '연결하는 중' : `${name} 계정으로 계속`}</span>`}</button>`;
};
const socialGroup = (p: Props, marks: string[]) =>
  `<div class="ui-social-login-group" data-layout="${p.layout}" role="group" aria-label="다른 계정으로 계속" data-ui="social-login">${marks.map((m) => social(p, m)).join('')}</div>`;

/* ---------- password field and strength ---------- */

const passwordField = (p: Props, o: Props = {}) => {
  const id = o.id || UI.uid('pw'),
    shown = p.visible === 'true',
    err = p.state === 'error';
  const value = o.value !== undefined ? o.value : err ? 'plan' : 'plan-2026';
  const help =
    o.help === false
      ? ''
      : `<span class="ui-help"${err ? ' data-tone="error"' : ''} aria-live="polite">${err ? warn('8자 이상 적어 주세요') : '8자 이상, 숫자를 섞어서'}</span>`;
  return `<div ${attrs('password-field', p)} data-ui="password-field"><label class="ui-label" for="${id}">${o.label || '비밀번호'}</label><span class="ui-password-field__box"><input class="ui-input ui-password-field__input" id="${id}" type="${shown ? 'text' : 'password'}" value="${esc(value)}" autocomplete="off" spellcheck="false"${err ? ' aria-invalid="true"' : ''}${p.state === 'focus' ? ' data-state="focus"' : ''}${off(p)}><button type="button" class="ui-password-field__toggle" aria-label="비밀번호 보기" aria-pressed="${shown}"${off(p)}>${icon(shown ? 'eye-off' : 'eye')}</button></span>${help}</div>`;
};

const RULES: [string, string, (v: string) => boolean][] = [
  ['length', '8자 이상', (v) => v.length >= 8],
  ['letter', '영문', (v) => /[A-Za-z]/.test(v)],
  ['digit', '숫자', (v) => /\d/.test(v)],
  ['symbol', '기호', (v) => /[!-/:-@[-`{-~]/.test(v)],
];
const LEVELS: Record<string, [string, number]> = {
  empty: ['입력 전', 0],
  weak: ['약함', 1],
  fair: ['보통', 2],
  good: ['좋음', 3],
  strong: ['강함', 4],
};
const SAMPLES: Record<string, string> = {
  empty: '',
  weak: 'plan26',
  fair: 'planplan',
  good: 'plan2026',
  strong: 'plan-2026!',
};
/* a short password is weak whatever it is made of; from eight characters on, every kind adds a bar */
const grade = (v: string) => {
  if (!v) return 'empty';
  const n = RULES.filter((r) => r[2](v)).length;
  return v.length < 8 || n < 2 ? 'weak' : ['fair', 'fair', 'fair', 'good', 'strong'][n];
};
const strength = (level: string, value: string, target?: string) => {
  const [word, n] = LEVELS[level]!;
  return `<div class="ui-password-strength" data-level="${level}" data-ui="password-strength"${target ? ` data-for="${target}"` : ''}><div class="ui-password-strength__meter" role="meter" aria-label="비밀번호 강도" aria-valuemin="0" aria-valuemax="4" aria-valuenow="${n}" aria-valuetext="${word}"><span class="ui-password-strength__bars"><i></i><i></i><i></i><i></i></span><span class="ui-password-strength__word">${word}</span></div><ul class="ui-password-strength__rules" aria-label="조건">${RULES.map(([k, t, f]) => `<li data-rule="${k}" data-met="${f(value)}">${t}</li>`).join('')}</ul></div>`;
};

/* ---------- one-time code ---------- */

const otp = (p: Props, digits = '') => {
  const v =
    p.state === 'filled' || p.state === 'error' ? '412907' : p.state === 'focus' ? '412' : digits;
  return `<div ${attrs('otp-input', p)} role="group" aria-label="인증번호 6자리" data-ui="otp-input">${[
    0, 1, 2, 3, 4, 5,
  ]
    .map(
      (i) =>
        `<input class="ui-input ui-otp-input__box" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="${i ? 'off' : 'one-time-code'}" aria-label="${i + 1}번째 자리" value="${v[i] || ''}"${p.state === 'error' ? ' aria-invalid="true"' : ''}${p.state === 'focus' && i === 3 ? ' data-state="focus"' : ''}${off(p)}>`,
    )
    .join('')}</div>`;
};

/* ---------- remember me, terms ---------- */

const KEEP: Record<string, string> = {
  false: '창을 닫으면 로그아웃됩니다',
  true: '이 기기에서 30일 동안 유지됩니다',
};
const remember = (p: Props) => {
  const id = UI.uid('keep');
  return `<div ${attrs('remember-me', p)} data-ui="remember-me"><label class="ui-checkbox"${p.state === 'focus' ? ' data-state="focus"' : ''}><input type="checkbox" aria-describedby="${id}"${p.checked === 'true' ? ' checked' : ''}${off(p)}><span class="ui-checkbox__box"></span><span>로그인 상태 유지</span></label><span class="ui-help ui-remember-me__note" id="${id}" aria-live="polite">${KEEP[p.checked]}</span></div>`;
};

const TERMS: [string, boolean][] = [
  ['이용 약관', true],
  ['개인정보 수집·이용', true],
  ['소식 받기', false],
];
const terms = (
  p: Props,
  list = TERMS,
) => `<div ${attrs('terms-consent', p)} role="group" aria-label="약관 동의" data-ui="terms-consent">
    <div class="ui-terms-consent__all"><label class="ui-checkbox"><input type="checkbox" data-all><span class="ui-checkbox__box"></span><span>전체 동의</span></label><span class="ui-tag ui-terms-consent__status" aria-live="polite"></span></div>
    ${list.map(([t, req]) => `<div class="ui-terms-consent__row"><label class="ui-checkbox ui-terms-consent__check"><input type="checkbox"${req ? ' data-required' : ''}${p.state === 'all-done' || (p.state === 'required-done' && req) ? ' checked' : ''}><span class="ui-checkbox__box"></span><span class="ui-terms-consent__name">${t}<em data-required="${req}">${req ? '필수' : '선택'}</em></span></label><button type="button" class="ui-terms-consent__view" aria-label="${t} 전문 보기" data-toast="${t} 전문을 엽니다">${icon('chevron-right', 's')}</button></div>`).join('')}
  </div>`;

/* ---------- biometric prompt ---------- */

const BIO: Record<
  string,
  { glyph: string; title: string; wait: string; press: string; done: string }
> = {
  fingerprint: {
    glyph: 'fingerprint',
    title: '지문으로 로그인',
    wait: '센서에 손가락을 올려 주세요',
    press: '지문 인식해 보기',
    done: '지문으로 로그인했습니다',
  },
  face: {
    glyph: 'scan-face',
    title: '얼굴로 로그인',
    wait: '화면을 바라봐 주세요',
    press: '얼굴 인식해 보기',
    done: '얼굴로 로그인했습니다',
  },
};
const BIO_SAYS: Record<string, string> = {
  scanning: '확인하는 중',
  success: '확인했습니다',
  failed: '인식하지 못했습니다. 다시 해 주세요',
};
const glyph = (name: string) =>
  icon(name).replace('class="ui-icon"', 'class="ui-icon ui-biometric-prompt__glyph"');
const bioInner = (p: Props, static_: boolean) => {
  const t = BIO[p.type]!;
  return `<h2 class="ui-biometric-prompt__title">${t.title}</h2><button type="button" class="ui-biometric-prompt__sensor" aria-label="${t.press}">${glyph(p.state === 'success' ? 'check' : t.glyph)}</button><p class="ui-biometric-prompt__text" aria-live="polite">${BIO_SAYS[p.state] || t.wait}</p>
      <div class="ui-biometric-prompt__foot"><button type="button" class="ui-button" data-variant="secondary"${static_ ? '' : ' data-close'}>취소</button><button type="button" class="ui-button" data-variant="secondary"${static_ ? '' : ' data-close data-say="비밀번호 입력으로 바꿉니다"'}>비밀번호 사용</button></div>`;
};

export const login: Topic = {
  id: 'login',
  ko: '로그인',
  en: 'Login',
  group: 'screens',
  note: '들어오고 가입할 때 쓰는 조각',
  items: [
    {
      id: 'login-form',
      ko: '로그인 폼',
      en: 'Login form',
      also: ['로그인 창', '사인인 폼', '로그인 박스'],
      keywords: [
        '메일과 비밀번호 칸 두 개',
        '칸 두 개 밑에 검은 단추',
        '아이디 비번 넣는 곳',
        '들어가는 화면',
      ],
      use: '메일과 비밀번호로 들어오게 할 때.',
      diff: { 'social-login': '칸에 직접 적어 넣는다' },
      props: { density: ['regular', 'compact'], state: ['default', 'error'] },
      labels: { regular: '라벨 위에', compact: '붙여서' },
      parts: {
        '메일 칸': 'email-field',
        '비밀번호 칸': 'password-field',
        '오류 글': 'inline-error',
        보내기: 'submit',
      },
      tokens: ['color/surface', 'space/1', 'space/2', 'space/4', 'radius/s', 'line/strong'],
      wide: true,
      render: (p) => loginForm(p),
      stage: () => loginForm({ density: 'compact', state: 'default' }),
    },
    {
      id: 'single-column-frame',
      ko: '한 단 틀',
      en: 'Single-column frame',
      also: ['로그인 화면 틀', '가입 화면 틀', '가운데 한 단', '한 가지 일 화면'],
      keywords: [
        '가운데 좁은 한 줄만 있는 화면',
        '로그인 화면의 바깥 틀',
        '위에서 조금 내려온 가운데 칸',
        '옆 기둥도 탭도 없는 화면',
      ],
      use: '로그인, 가입, 새 비밀번호, 프로젝트 들어가기, AI 허락처럼 한 가지 일만 하는 화면의 바깥 틀을 세울 때. 가운데 한 단이 360 폭이고, 넓은 화면에서는 위에서 화면 높이의 12%, 휴대폰에서는 6% 내려온다. 휴대폰 모양에서는 단추가 손가락 높이가 된다.',
      diff: {
        'app-frame': '옆 기둥과 탭 없이 가운데 한 단만 있다',
        'login-form': '칸 모음을 담는 바깥 틀',
      },
      props: { form: ['pc', 'phone', 'auto'] },
      labels: { form: '모양', pc: '넓은 화면', phone: '휴대폰', auto: '창 폭 따라' },
      parts: { 로고: 'logo', 제목: 'heading', 단: 'column', '아래 줄': 'foot' },
      slots: { children: 'column', props: ['logo', 'heading', 'foot'] },
      tokens: [
        'color/ground',
        'color/ink-3',
        'color/line',
        'type/display',
        'type/body',
        'space/5',
        'size/hit-touch',
        'size/logo',
        'radius/s',
        'line/hair',
        'screen/column',
        'screen/phone',
      ],
      wide: true,
      render: (p) => singleColumnFrame(p),
      stage: () =>
        `<div class="demo-login-frames">${singleColumnFrame({ form: 'pc' })}${singleColumnFrame({ form: 'phone' })}</div>`,
    },
    {
      id: 'social-login',
      ko: '소셜 로그인',
      en: 'Social login',
      also: ['간편 로그인', 'SNS 로그인', '다른 계정으로 계속'],
      keywords: [
        '다른 계정으로 계속 단추',
        '동그란 표시가 붙은 긴 단추',
        '가입 없이 들어가기',
        '또는 아래 단추들',
      ],
      use: '이미 가진 다른 계정으로 들어오게 할 때.',
      diff: { 'login-form': '적지 않고 다른 계정을 빌린다' },
      props: {
        layout: ['stacked', 'icons'],
        state: ['default', 'hover', 'connecting', 'disabled'],
      },
      labels: { stacked: '긴 단추', icons: '표시만', connecting: '연결 중' },
      parts: { 표시: 'provider-mark', 글: 'label' },
      tokens: [
        'color/ink',
        'color/cta',
        'color/on-cta',
        'type/small',
        'space/2',
        'space/3',
        'size/control',
        'size/hit-touch',
        'radius/s',
        'radius/pill',
        'line/hair',
      ],
      wide: true,
      render: (p) => socialGroup(p, p.layout === 'icons' ? ['a', 'b', 'c'] : ['a']),
      stage: () =>
        `<div class="demo-login-stack" data-gap="2"><div class="ui-divider" data-orientation="horizontal" data-type="label" role="separator">또는</div>${socialGroup({ layout: 'stacked', state: 'default' }, ['a', 'b'])}</div>`,
    },
    {
      id: 'password-field',
      ko: '비밀번호 필드',
      en: 'Password field',
      also: ['패스워드 인풋', '비밀번호 입력 칸'],
      keywords: [
        '점으로 가려지는 칸',
        '눈 모양 단추가 있는 칸',
        '눌러서 비밀번호 보기',
        '비번 넣는 곳',
      ],
      use: '비밀번호를 가린 채 받고, 눌러서 볼 때.',
      diff: {
        'text-field': '글자를 가리고 눈 단추가 있다',
        'otp-input': '외워 둔 것을 한 칸에 받는다',
      },
      props: { visible: ['false', 'true'], state: ['default', 'focus', 'error', 'disabled'] },
      labels: { visible: '보이기', false: '가림', true: '보임' },
      parts: {
        라벨: 'label',
        칸: 'input',
        '보기 단추': 'visibility-toggle',
        도움말: 'helper-text',
      },
      slots: { props: ['label', 'helper-text'] },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/ink-4',
        'space/1',
        'space/2',
        'size/control',
        'radius/s',
        'motion/fast',
      ],
      wide: true,
      render: (p) => passwordField(p),
    },
    {
      id: 'password-strength',
      ko: '비밀번호 강도',
      en: 'Password strength',
      also: ['강도 표시', '패스워드 미터', '안전도 막대'],
      keywords: [
        '비밀번호 밑 네 칸 막대',
        '약함 보통 강함',
        '치는 대로 차오르는 막대',
        '조건에 체크가 붙는 줄',
      ],
      use: '새 비밀번호가 얼마나 튼튼한지 알릴 때.',
      diff: {
        'inline-error': '틀림이 아니라 정도를 알린다',
        'progress-bar': '일이 아니라 세기를 잰다',
      },
      props: { level: ['empty', 'weak', 'fair', 'good', 'strong'] },
      labels: {
        level: '세기',
        empty: '입력 전',
        weak: '약함',
        fair: '보통',
        good: '좋음',
        strong: '강함',
      },
      parts: { 막대: 'bars', 낱말: 'level-word', 조건: 'rules' },
      tokens: [
        'color/ink',
        'color/ink-3',
        'color/line-control',
        'color/cta',
        'color/danger',
        'type/label',
        'space/1',
        'space/2',
        'space/3',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => strength(p.level, SAMPLES[p.level]!),
      stage: () => {
        const id = UI.uid('pw');
        return `<div class="demo-login-stack">${passwordField({ visible: 'false', state: 'default' }, { id, value: SAMPLES.weak, label: '새 비밀번호', help: false })}${strength('weak', SAMPLES.weak!, id)}</div>`;
      },
    },
    {
      id: 'otp-input',
      ko: '인증번호 입력',
      en: 'OTP input',
      also: ['OTP 인풋', '코드 인풋', '핀 입력'],
      keywords: [
        '숫자 한 칸씩 여섯 칸',
        '문자로 온 번호 넣기',
        '네모 칸이 나란히',
        '한 글자 치면 옆 칸으로',
      ],
      use: '문자나 메일로 보낸 숫자를 받을 때.',
      diff: { 'password-field': '한 번만 쓰는 숫자', 'text-field': '한 칸에 숫자 하나씩' },
      props: { state: ['default', 'focus', 'filled', 'error', 'disabled'] },
      labels: { filled: '다 채움' },
      parts: { 칸: 'digit-box' },
      tokens: [
        'color/ink',
        'color/ink-3',
        'color/line-control',
        'type/title',
        'type/input-touch',
        'space/2',
        'size/control',
        'size/hit-touch',
        'radius/s',
        'line/hair',
      ],
      render: (p) => otp(p),
      stage: () =>
        `<div class="demo-login-stack" data-fit="content" data-ui="login-otp"><div class="demo-login-head"><span class="ui-label">인증번호</span><button type="button" class="ui-forgot-password-link ui-link" data-again>다시 받기</button></div>${otp({ state: 'default' }, '412')}<span class="ui-inline-error" data-type="hint" aria-live="polite">메일로 보낸 숫자 6자리</span></div>`,
    },
    {
      id: 'remember-me',
      ko: '로그인 유지',
      en: 'Remember me',
      also: ['자동 로그인', '로그인 상태 유지'],
      keywords: [
        '로그인 단추 옆 체크',
        '다음에도 들어와 있기',
        '자동으로 로그인',
        '상태 유지 네모',
      ],
      use: '다음에도 로그인을 유지할지 물을 때.',
      diff: { checkbox: '로그인 유지만 묻는다', switch: '로그인할 때 함께 적용된다' },
      props: { checked: ['false', 'true'], state: ['default', 'focus', 'disabled'] },
      labels: { false: '유지 안 함', true: '유지' },
      parts: { 체크: 'checkbox', 곁글: 'note' },
      tokens: ['type/label', 'space/2'],
      render: (p) => remember(p),
      stage: () =>
        `<div class="demo-login-stack" data-gap="2" data-ui="login-remember"><input class="ui-input demo-login-pw" type="password" value="plan-2026" aria-label="비밀번호" autocomplete="off"><div class="demo-login-split">${remember({ checked: 'false', state: 'default' })}<button type="button" class="ui-button" data-variant="primary">로그인</button></div></div>`,
    },
    {
      id: 'forgot-password-link',
      ko: '비밀번호 찾기',
      en: 'Forgot password link',
      also: ['비밀번호 재설정 링크', '비번 찾기'],
      keywords: [
        '비밀번호를 잊으셨나요',
        '비밀번호 칸 옆 작은 글',
        '비번 잊었을 때 누르는 곳',
        '재설정 메일 받기',
      ],
      use: '비밀번호를 잊은 사람을 재설정으로 보낼 때.',
      diff: { link: '재설정 흐름으로 들어간다' },
      props: { state: ['default', 'hover', 'focus'] },
      tokens: ['color/ink', 'color/ink-2', 'color/line-control', 'type/label'],
      render: (p) =>
        `<a href="#" ${attrs('forgot-password-link', p, 'ui-link')}>비밀번호를 잊으셨나요?</a>`,
      stage: () => {
        const id = UI.uid('forgot');
        return `<div class="demo-login-stack" data-ui="login-forgot">
            <div class="demo-login-stack" data-view="login"><div class="demo-login-head"><label class="ui-label" for="${id}-p">비밀번호</label><a href="#" class="ui-forgot-password-link ui-link">비밀번호를 잊으셨나요?</a></div><input class="ui-input demo-login-pw" id="${id}-p" type="password" value="plan-2026" autocomplete="off"><button type="button" class="ui-button demo-login-wide" data-variant="primary" data-toast="로그인했습니다" data-toast-type="success">로그인</button></div>
            <form class="demo-login-stack" data-view="reset" novalidate hidden><div class="demo-login-head"><label class="ui-label" for="${id}-m">가입한 메일</label><button type="button" class="ui-forgot-password-link ui-link" data-back>로그인으로</button></div><div class="demo-login-pair"><input class="ui-input" id="${id}-m" type="email" placeholder="name@example.com" autocomplete="off" spellcheck="false"><button type="submit" class="ui-button" data-variant="primary">링크 받기</button></div><span class="ui-inline-error" data-type="hint" aria-live="polite">재설정 링크를 메일로 보냅니다</span></form>
            <div class="demo-login-sent" data-view="sent" role="status" hidden>${icon('check-circle')}<b>재설정 링크를 보냈습니다</b><span>받은 편지함을 확인해 주세요.</span><button type="button" class="ui-forgot-password-link ui-link" data-back>로그인으로 돌아가기</button></div>
          </div>`;
      },
    },
    {
      id: 'terms-consent',
      ko: '약관 동의',
      en: 'Terms consent',
      also: ['전체 동의', '이용 약관 체크', '동의 받기'],
      keywords: [
        '전체 동의 체크',
        '필수 선택이 적힌 체크 줄',
        '가입할 때 동의하는 곳',
        '약관 옆 화살표',
      ],
      use: '가입할 때 약관 동의를 한꺼번에 받을 때.',
      diff: {
        checkbox: '필수와 선택을 나눠 묻는다',
        'pre-checked-consent': '처음에는 모두 비어 있다',
        'consent-list': '권한이 아니라 약관, 필수 줄도 사람이 직접 체크한다',
      },
      needs: ['basics', 'form'],
      props: { state: ['empty', 'required-done', 'all-done'] },
      labels: { empty: '빈 칸', 'required-done': '필수만', 'all-done': '모두' },
      parts: {
        '전체 동의': 'agree-to-all',
        '약관 줄': 'term-row',
        '필수 선택 표시': 'required-mark',
        '전문 보기': 'view-link',
        '남은 수': 'status',
      },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'type/small',
        'space/1',
        'space/2',
        'size/control',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => terms(p),
      /* the cell shows a piece: the row for all, one term that is required and the one that is not */
      stage: (p) => terms(p, [TERMS[0]!, TERMS[2]!]),
    },
    {
      id: 'biometric-prompt',
      ko: '생체 인증',
      en: 'Biometric prompt',
      also: ['지문 인증', '얼굴 인식', '바이오 인증 창'],
      keywords: [
        '지문 그림이 있는 작은 창',
        '얼굴로 로그인',
        '손가락을 올리라는 창',
        '아래에 뜨는 인증 창',
      ],
      use: '지문이나 얼굴로 본인을 확인할 때.',
      diff: { 'alert-dialog': '지문이나 얼굴로 답한다', 'bottom-sheet': '기기가 띄우는 정해진 창' },
      props: { type: ['fingerprint', 'face'], state: ['waiting', 'scanning', 'success', 'failed'] },
      labels: {
        fingerprint: '지문',
        face: '얼굴',
        waiting: '기다림',
        scanning: '읽는 중',
        failed: '실패',
      },
      parts: {
        제목: 'title',
        '센서 그림': 'sensor-glyph',
        '안내 글': 'status-text',
        '다른 방법': 'fallback-action',
        막: 'scrim',
      },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/cta',
        'color/on-cta',
        'color/danger',
        'color/danger-subtle',
        'type/title',
        'space/2',
        'space/4',
        'space/5',
        'space/6',
        'radius/m',
        'radius/pill',
        'line/hair',
        'line/strong',
        'shadow/float',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) =>
        `<div ${attrs('biometric-prompt', p, 'ui-layer')} data-static role="dialog" aria-label="${BIO[p.type]!.title}">${bioInner(p, true)}</div>`,
      stage: () => {
        const f = UI.uid('bio'),
          c = UI.uid('bio');
        const dialog = (id: string, type: string) =>
          `<dialog class="ui-layer ui-biometric-prompt" data-type="${type}" data-state="waiting" id="${id}" aria-label="${BIO[type]!.title}" data-ui="biometric-prompt">${bioInner({ type, state: 'waiting' }, false)}</dialog>`;
        return `<div class="demo-login-row"><button type="button" class="demo-mini" aria-label="지문 인증 창 열기" data-open="#${f}"><i data-is="scrim"></i><i data-is="panel" class="demo-login-bio-panel"></i><i data-is="accent" class="demo-login-bio-dot"></i><i class="demo-login-bio-line"></i></button><button type="button" class="ui-button" data-icon="only" aria-label="지문으로 로그인" data-open="#${f}">${icon('fingerprint')}</button><button type="button" class="ui-button" data-icon="only" aria-label="얼굴로 로그인" data-open="#${c}">${icon('scan-face')}</button>${dialog(f, 'fingerprint')}${dialog(c, 'face')}</div>`;
      },
    },
  ],
};

/* login-form: checks both fields on submit and writes each message beside its field */
UI.part('login-form', (el) => {
  const fields = $$('.ui-login-form__input', el);
  const say = (input: El, text: string) => {
    const msg = $('.ui-login-form__error', input.parentElement!);
    if (text) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    msg.hidden = !text;
    msg.innerHTML = text ? warn(text) : '';
  };
  on(el, 'submit', (e) => {
    e.preventDefault();
    const bad = fields.filter((i) => {
      const text = CHECK[i.name]!(i.value);
      say(i, text);
      return text;
    });
    el.dataset.state = bad.length ? 'error' : 'default';
    if (bad.length) bad[0]!.focus();
    else UI.toast('로그인했습니다', { type: 'success' });
  });
  /* a message leaves as soon as its field is corrected */
  on(el, 'input', (e) => {
    if (e.target.getAttribute('aria-invalid') === 'true') {
      say(e.target, '');
      if (!$('[aria-invalid="true"]', el)) el.dataset.state = 'default';
    }
  });
});

/* social-login (on the group): the pressed button waits for the other account, the rest stand by */
UI.part('social-login', (el) => {
  on(el, 'click', (e) => {
    const b = e.target.closest('.ui-social-login');
    if (!b || b.dataset.state === 'connecting') return;
    const all = $$('.ui-social-login', el),
      label = $('.ui-social-login__label', b),
      was = label && label.textContent,
      name = b.dataset.mark.toUpperCase();
    b.dataset.state = 'connecting';
    b.setAttribute('aria-busy', 'true');
    if (label) label.textContent = '연결하는 중';
    all.forEach((x) => {
      if (x !== b) x.disabled = true;
    });
    setTimeout(() => {
      b.dataset.state = 'default';
      b.removeAttribute('aria-busy');
      if (label) label.textContent = was;
      all.forEach((x) => {
        x.disabled = false;
      });
      UI.toast(`${name} 계정으로 로그인했습니다`, { type: 'success' });
    }, 900);
  });
});

/* password-field: the eye shows and hides what was typed; the help line warns about Caps Lock */
UI.part('password-field', (el) => {
  const input = $('.ui-password-field__input', el),
    b = $('.ui-password-field__toggle', el),
    help = $('.ui-help', el);
  const was = help ? help.innerHTML : '';
  on(b, 'click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    el.dataset.visible = String(show);
    b.setAttribute('aria-pressed', String(show));
    b.innerHTML = icon(show ? 'eye-off' : 'eye');
  });
  const caps = (e: any) => {
    if (!help || !e.getModifierState) return;
    const locked = e.getModifierState('CapsLock');
    if (locked === (help.dataset.caps === 'true')) return;
    help.dataset.caps = String(locked);
    help.innerHTML = locked ? warn('Caps Lock이 켜져 있습니다') : was;
  };
  on(input, 'keydown', caps);
  on(input, 'keyup', caps);
});

/* password-strength: follows the field named in data-for as it is typed in */
UI.part('password-strength', (el) => {
  const input = el.dataset.for && (document.getElementById(el.dataset.for) as El);
  if (!input) return;
  const meter = $('[role=meter]', el),
    word = $('.ui-password-strength__word', el);
  const sync = () => {
    const v = input.value,
      level = grade(v)!;
    el.dataset.level = level;
    word.textContent = LEVELS[level]![0];
    meter.setAttribute('aria-valuenow', LEVELS[level]![1] as any);
    meter.setAttribute('aria-valuetext', LEVELS[level]![0]);
    RULES.forEach(([k, , f]) => {
      $(`[data-rule="${k}"]`, el).dataset.met = String(f(v));
    });
  };
  on(input, 'input', sync);
  sync();
});

/* otp-input: one digit per box. Typing moves on, Backspace moves back, a paste fills the row.
   Sends ui-change on every edit and ui-complete (detail: the code) when every box is filled. */
UI.part('otp-input', (el) => {
  const boxes = $$('.ui-otp-input__box', el);
  const tell = () => {
    const code = boxes.map((b) => b.value).join('');
    el.dispatchEvent(new CustomEvent('ui-change', { bubbles: true, detail: code }));
    if (code.length === boxes.length)
      el.dispatchEvent(new CustomEvent('ui-complete', { bubbles: true, detail: code }));
  };
  const fill = (from: number, digits: string) => {
    let i = from;
    digits.split('').forEach((d) => {
      if (i < boxes.length) boxes[i++]!.value = d;
    });
    boxes[Math.min(i, boxes.length - 1)]!.focus();
    tell();
  };
  boxes.forEach((b, i) => {
    on(b, 'focus', () => b.select());
    on(b, 'input', (e) => {
      /* one typed key replaces what the box held; anything longer (autofill) spreads over the row */
      const d = (e.inputType === 'insertText' && e.data ? e.data : b.value).replace(/\D/g, '');
      b.value = '';
      if (d) fill(i, d);
      else tell();
    });
    on(b, 'keydown', (e) => {
      if (e.key === 'Backspace') {
        e.preventDefault();
        if (b.value) b.value = '';
        else if (i) {
          boxes[i - 1]!.value = '';
          boxes[i - 1]!.focus();
        }
        tell();
      } else if (e.key === 'ArrowLeft' && i) {
        e.preventDefault();
        boxes[i - 1]!.focus();
      } else if (e.key === 'ArrowRight' && i < boxes.length - 1) {
        e.preventDefault();
        boxes[i + 1]!.focus();
      }
    });
    on(b, 'paste', (e) => {
      e.preventDefault();
      const d = ((e.clipboardData && e.clipboardData.getData('text')) || '').replace(/\D/g, '');
      if (!d) return;
      if (d.length >= boxes.length)
        boxes.forEach((x) => {
          x.value = '';
        });
      fill(d.length >= boxes.length ? 0 : i, d);
    });
  });
});

/* remember-me: the note under the box says what the choice means */
UI.part('remember-me', (el) => {
  const input = $('input', el),
    note = $('.ui-remember-me__note', el);
  on(input, 'change', () => {
    el.dataset.checked = String(input.checked);
    note.textContent = KEEP[input.checked]!;
  });
});

/* terms-consent: "agree to all" stands for every row; data-ok says whether the required ones are done */
UI.part('terms-consent', (el) => {
  const all = $('[data-all]', el),
    rows = $$('.ui-terms-consent__row input', el),
    status = $('.ui-terms-consent__status', el);
  const sync = () => {
    const n = rows.filter((c) => c.checked).length,
      left = rows.filter((c) => c.hasAttribute('data-required') && !c.checked).length;
    all.checked = n === rows.length;
    all.indeterminate = n > 0 && n < rows.length;
    el.dataset.state = n === rows.length ? 'all-done' : left ? 'empty' : 'required-done';
    el.dataset.ok = String(!left);
    status.textContent = left ? `필수 ${left}개 남음` : '필수 완료';
    el.dispatchEvent(new CustomEvent('ui-change', { bubbles: true, detail: { ok: !left } }));
  };
  on(all, 'change', () => {
    rows.forEach((c) => {
      c.checked = all.checked;
    });
    sync();
  });
  rows.forEach((c) => on(c, 'change', sync));
  sync();
});

/* biometric-prompt (on the dialog): there is no sensor on a page, so a press on the glyph stands
   for the finger or the face. It reads, confirms, and closes; what it then says comes after closing. */
UI.part('biometric-prompt', (el) => {
  const t = BIO[el.dataset.type!]!,
    sensor = $('.ui-biometric-prompt__sensor', el),
    text = $('.ui-biometric-prompt__text', el);
  let timers: number[] = [],
    said: [string, any] | null = null;
  const set = (state: string) => {
    el.dataset.state = state;
    sensor.innerHTML = glyph(state === 'success' ? 'check' : t.glyph);
    text.textContent = BIO_SAYS[state] || t.wait;
  };
  on(sensor, 'click', () => {
    if (el.dataset.state === 'scanning' || el.dataset.state === 'success') return;
    set('scanning');
    timers = [
      window.setTimeout(() => set('success'), 900),
      window.setTimeout(() => {
        said = [t.done, { type: 'success' }];
        UI.close(el as HTMLDialogElement);
      }, 1600),
    ];
  });
  on(el, 'click', (e) => {
    const b = e.target.closest('[data-say]');
    if (b) said = [b.dataset.say, {}];
  });
  on(el, 'close', () => {
    timers.forEach(clearTimeout);
    set('waiting');
    if (said) UI.toast(said[0], said[1]);
    said = null;
  });
});

/* login-otp (sample): checks the code once all six are in; "다시 받기" empties the row */
UI.part('login-otp', (el) => {
  const msg = $('.ui-inline-error', el),
    boxes = $$('.ui-otp-input__box', el);
  let timer: number | undefined;
  const say = (type: string, text: string, mark?: string) => {
    msg.dataset.type = type;
    msg.innerHTML = (mark ? icon(mark, 's') : '') + text;
  };
  on(el, 'ui-change', () => {
    clearTimeout(timer);
    say('hint', '메일로 보낸 숫자 6자리');
  });
  on(el, 'ui-complete', () => {
    clearTimeout(timer);
    say('hint', '확인하는 중');
    timer = window.setTimeout(() => say('success', '확인했습니다', 'check'), 600);
  });
  on($('[data-again]', el), 'click', () => {
    clearTimeout(timer);
    boxes.forEach((b) => {
      b.value = '';
    });
    say('hint', '새 번호를 보냈습니다');
    boxes[0]!.focus();
  });
});

/* login-remember (sample): the button says what the box decided */
UI.part('login-remember', (el) => {
  on($(':scope .demo-login-split > .ui-button', el), 'click', () =>
    UI.toast(
      $('.ui-remember-me input', el).checked
        ? '로그인했습니다. 30일 동안 유지됩니다'
        : '로그인했습니다',
      { type: 'success' },
    ),
  );
});

/* login-forgot (sample): the link swaps the password row for the reset step, then for the receipt */
UI.part('login-forgot', (el) => {
  const views = $$(':scope > [data-view]', el),
    form = $('form', el),
    mail = $('input[type=email]', el),
    msg = $('.ui-inline-error', form);
  const show = (name: string) => {
    views.forEach((v) => {
      v.hidden = v.dataset.view !== name;
    });
    return views.find((v) => v.dataset.view === name);
  };
  const say = (type: string, text: string) => {
    msg.dataset.type = type;
    msg.innerHTML = type === 'error' ? warn(text) : text;
    if (type === 'error') mail.setAttribute('aria-invalid', 'true');
    else mail.removeAttribute('aria-invalid');
  };
  on(el, 'click', (e) => {
    if (e.target.closest('a.ui-forgot-password-link')) {
      e.preventDefault();
      show('reset');
      say('hint', '재설정 링크를 메일로 보냅니다');
      mail.focus();
    } else if (e.target.closest('[data-back]')) {
      mail.value = '';
      $('.ui-forgot-password-link', show('login')).focus();
    }
  });
  on(form, 'submit', (e) => {
    e.preventDefault();
    const text = CHECK.mail!(mail.value);
    if (text) {
      say('error', text);
      mail.focus();
      return;
    }
    $('[data-back]', show('sent')).focus();
  });
  on(mail, 'input', () => {
    if (mail.getAttribute('aria-invalid') === 'true') say('hint', '재설정 링크를 메일로 보냅니다');
  });
});
