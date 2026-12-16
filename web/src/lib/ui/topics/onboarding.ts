/* Topic: 온보딩 (Onboarding). Registry and behaviour; the look is in onboarding.css.
   How a first-time person is let in: the first screen, a few pages to swipe, a welcome, a tour,
   a list of first things to do, asking before the system asks, choices that shape the start.
   The welcome card follows the desktop tool's first-run card (hairline, the dialog radius, a 20px
   title, a full-width near-black action); the setup checklist follows its step rail (the point colour
   for the current step's mark, a green tick for a done one, the current row on the selected ground).
   The point colour appears only where the rules allow it: the ring around a tour's target, the
   current step's mark, the dot that invites. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, pic, $, $$, on } = UI;
const btn = UI.button;
const phone = (inner: string, extra = '') =>
  `<div class="demo-onboarding-phone"${extra}>${inner}</div>`;
const mark = '<span class="demo-onboarding-mark" aria-hidden="true"><i></i></span>';

/* splash screen: the mark alone while the app wakes up */
const splash = (p: Props) =>
  `<div ${attrs('splash-screen', p)}><span class="ui-splash-screen__logo">${mark}</span>${p.mark === 'logo-name' ? '<b class="ui-splash-screen__name">도면함</b>' : ''}</div>`;

/* walkthrough: three pages before the app, one idea each */
const pages: [string, string][] = [
  ['plan', '도면을 한곳에'],
  ['section', '고친 곳만 바로'],
  ['site', '함께 보고 답하기'],
];
const walk = (p: Props) =>
  `<div ${attrs('walkthrough', p)} data-ui="walkthrough" data-page="0" role="region" aria-roledescription="안내" aria-label="처음 안내" tabindex="0"><div class="ui-walkthrough__view"><div class="ui-walkthrough__track">${pages.map(([g, t], i) => `<section class="ui-walkthrough__page" aria-label="${i + 1} / 3"${i ? ' aria-hidden="true"' : ''}><span class="ui-walkthrough__pic">${pic(g)}</span><b>${t}</b></section>`).join('')}</div></div><button type="button" class="ui-walkthrough__skip">건너뛰기</button><div class="ui-walkthrough__foot"><span class="ui-walkthrough__dots" aria-hidden="true">${pages.map((_, i) => `<i${i === 0 ? ' data-on' : ''}></i>`).join('')}</span>${p.controls === 'button' ? btn({ variant: 'primary', size: 's', label: '다음' }) : '<span class="ui-walkthrough__hint">밀어서 넘기기</span>'}</div><p class="ui-walkthrough__done" hidden>${icon('check')}앱을 시작합니다</p></div>`;

/* welcome modal: one card that greets, says three things and offers a start */
const welcomeInner = (live: boolean) =>
  `${mark}<h2>처음 오셨군요</h2><p class="ui-welcome-modal__lead">세 가지만 알면 바로 쓸 수 있습니다.</p><ul class="ui-welcome-modal__points">${[
    ['folder', '도면을 폴더째 올립니다'],
    ['edit', '고친 곳에 메모를 남깁니다'],
    ['share', '링크로 함께 봅니다'],
  ]
    .map(([g, t]) => `<li>${icon(g!)}${t}</li>`)
    .join(
      '',
    )}</ul><div class="ui-welcome-modal__foot"><button type="button" class="ui-button" data-variant="primary"${live ? ' data-close data-welcome="start"' : ''}>둘러보기 시작</button><button type="button" class="ui-button" data-variant="ghost"${live ? ' data-close data-welcome="later"' : ''}>나중에</button></div>`;

/* product tour: a numbered card that walks the real screen, a ring around each target */
const tourSteps: [string, string][] = [
  ['새 도면', '여기서 만듭니다.'],
  ['찾기', '번호로 찾습니다.'],
  ['공유', '링크로 나눕니다.'],
];
const tour = (p: Props) => {
  const run = p.state !== 'done';
  return `<div class="demo-onboarding-screen" data-ui="product-tour"${run ? ' data-touring' : ''}><div class="demo-onboarding-bar">${[
    ['plus', '새 도면'],
    ['search', '찾기'],
    ['share', '공유'],
  ]
    .map(
      ([g, t], i) =>
        `<button type="button" class="ui-button" data-size="s" data-icon="only" aria-label="${t}" data-tour-at="${i}"${i === 0 && run ? ' data-tour-target' : ''}>${icon(g!)}</button>`,
    )
    .join(
      '',
    )}</div><div class="demo-lines"></div><div ${attrs('product-tour', p)} role="dialog" aria-label="둘러보기"${run ? '' : ' hidden'}><p class="ui-product-tour__text"><b data-t>${tourSteps[0]![0]}</b> <span data-d>${tourSteps[0]![1]}</span></p><div class="ui-product-tour__foot"><span class="ui-product-tour__step"><span data-n>1</span> / 3</span><button type="button" class="ui-button" data-variant="ghost" data-size="s" data-skip>건너뛰기</button><button type="button" class="ui-button" data-variant="primary" data-size="s" data-next>다음</button></div></div><button type="button" class="ui-button demo-onboarding-again" data-size="s"${run ? ' hidden' : ''}>${icon('refresh')}다시 둘러보기</button></div>`;
};

/* setup checklist: the first things to do, with the current one marked */
const setup = ['프로필', '첫 도면', '동료 초대', '알림 켜기'];
const checklist = (p: Props) => {
  const done = p.state === 'done' ? 4 : 2;
  return `<div ${attrs('setup-checklist', p)} data-ui="setup-checklist"><p class="ui-setup-checklist__head"><b>시작하기</b><span class="ui-setup-checklist__count"><span data-count>${done}/4</span></span><span class="ui-setup-checklist__all">${icon('check-circle')}준비를 마쳤습니다</span></p><ol class="ui-setup-checklist__steps">${setup
    .map(
      (t, i) =>
        `<li data-step-state="${i < done ? 'done' : i === done ? 'current' : 'todo'}"><button type="button" class="ui-setup-checklist__row"${i < done ? ' aria-disabled="true"' : ''}><span class="ui-setup-checklist__mark">${icon('check')}</span><span class="ui-setup-checklist__name">${t}</span></button></li>`,
    )
    .join('')}</ol></div>`;
};

/* permission priming: say why before the system's own question */
const priming = (p: Props) => {
  const cam = p.kind === 'camera';
  return `<div ${attrs('permission-priming', p)} data-ui="permission-priming" tabindex="-1"><div class="ui-permission-priming__body"><span class="ui-permission-priming__icon">${icon(cam ? 'camera' : 'bell')}</span><p class="ui-permission-priming__why"><b>${cam ? '현장 사진 바로 올리기' : '검토 요청 알림'}</b>${cam ? '찍은 사진이 도면에 붙습니다' : '요청이 오면 바로 알립니다'}</p></div><div class="ui-permission-priming__foot">${btn({ variant: 'primary', size: 's', label: cam ? '카메라 허용' : '알림 켜기' })}<button type="button" class="ui-button" data-variant="ghost" data-size="s" data-later>나중에</button></div><p class="ui-permission-priming__said" hidden></p><div class="ui-permission-priming__system" hidden><div role="alertdialog" aria-label="시스템 권한 묻기"><p>이 앱이 ${cam ? '카메라를 쓰려고' : '알림을 보내려고'} 합니다</p><span><button type="button" data-answer="no">허용 안 함</button><button type="button" data-answer="yes">허용</button></span></div></div></div>`;
};

/* personalization: a few choices that shape what comes first */
const fields = ['주거', '문화', '업무', '조경', '실내', '도시'];
const personal = (p: Props) => {
  const picked = p.state === 'picked';
  return `<div ${attrs('personalization', p)} data-ui="personalization"><div class="ui-personalization__q"><b>관심 분야를 고르세요</b><span class="ui-personalization__count" data-count>${picked ? 2 : 0}개 고름</span><span class="ui-personalization__said" aria-live="polite"></span>${btn({ variant: 'primary', size: 's', label: '계속', state: picked ? 'default' : 'disabled' })}</div><div class="ui-personalization__chips">${fields.map((t, i) => `<button type="button" class="ui-chip" data-type="filter" aria-pressed="${picked && i < 2}">${t}</button>`).join('')}</div></div>`;
};

/* template picker: start from a shape, not from nothing */
const templates: [string, string][] = [
  ['빈 문서', 'blank'],
  ['평면 검토', 'plan'],
  ['회의록', 'lines'],
];
const preview = (g: string) =>
  g === 'plan' ? pic('plan') : g === 'lines' ? '<span class="demo-lines"></span>' : icon('plus');
const tpl = (p: Props) =>
  `<div ${attrs('template-picker', p)} data-ui="template-picker"><div class="ui-template-picker__grid" role="radiogroup" aria-label="시작할 틀">${templates
    .map(
      ([t, g], i) =>
        `<button type="button" role="radio" class="ui-template-picker__card" aria-checked="${i === 1}" tabindex="${i === 1 ? 0 : -1}"><span class="ui-template-picker__pic">${preview(g)}</span><span class="ui-template-picker__name">${t}</span></button>`,
    )
    .join('')}</div>${btn({ variant: 'primary', size: 's', label: '만들기' })}</div>`;

/* hotspot: a dot that invites a look at something new */
const hotspot = (p: Props) =>
  `<span ${attrs('hotspot', p)}><button type="button" class="ui-hotspot__dot" aria-expanded="${p.state === 'open'}" aria-label="새 기능 보기"></button><span class="ui-hotspot__card ui-float" role="dialog" aria-label="새 기능"${p.state === 'open' ? '' : ' hidden'}><span class="ui-hotspot__text"><b>단면 자르기</b><span>선을 그어 단면 보기</span></span><button type="button" class="ui-button" data-size="s" data-got-it>알겠어요</button></span></span>`;
const hotspotScreen = (p: Props, live: boolean) =>
  `<div class="demo-onboarding-screen" data-has-float${live ? ' data-ui="hotspot"' : ''}><div class="demo-onboarding-bar">${btn({ size: 's', icon: 'only', glyph: 'plus', label: '새 도면' })}<span class="demo-onboarding-anchor">${btn({ size: 's', icon: 'start', glyph: 'layers', label: '단면' })}${hotspot(p)}</span></div><div class="demo-lines"></div><button type="button" class="ui-button demo-onboarding-again" data-size="s" hidden>${icon('refresh')}점 다시 보기</button></div>`;

export const onboarding: Topic = {
  id: 'onboarding',
  ko: '온보딩',
  en: 'Onboarding',
  group: 'screens',
  note: '처음 온 사람을 들이는 것',
  items: [
    {
      id: 'splash-screen',
      ko: '스플래시 화면',
      en: 'Splash screen',
      also: ['스플래시', '런치 스크린', '시작 화면'],
      keywords: [
        '앱을 열면 잠깐 뜨는 로고',
        '가운데 로고 하나',
        '불러오는 동안의 첫 화면',
        '잠시 뒤 사라지는 화면',
      ],
      use: '앱이 깨어나는 잠깐을 로고로 채울 때.',
      diff: { walkthrough: '읽을 것 없이 잠깐 지나간다', skeleton: '내용 대신 로고만 보인다' },
      props: { mark: ['logo', 'logo-name'] },
      labels: { mark: '표지', logo: '로고만', 'logo-name': '로고와 이름' },
      parts: { 로고: 'logo', 이름: 'name' },
      tokens: ['color/surface', 'type/body', 'space/2', 'motion/slow', 'motion/ease'],
      render: (p) => phone(splash(p)),
      stage: (p) =>
        phone(
          `<div class="demo-onboarding-home" aria-hidden="true"><b>도면함</b><span class="demo-onboarding-tiles"><i></i><i></i><i></i></span><span class="demo-lines"></span></div>${splash(p)}`,
          ' data-ui="onboarding-splash" data-demo-motion role="button" tabindex="0" aria-label="앱 열기"',
        ),
    },
    {
      id: 'walkthrough',
      ko: '워크스루',
      en: 'Walkthrough',
      also: ['온보딩 슬라이드', '인트로 화면', '튜토리얼 화면'],
      keywords: [
        '처음에 넘겨 보는 서너 장',
        '그림과 한 줄 설명',
        '아래 점과 다음 버튼',
        '건너뛰기가 있는 안내',
      ],
      use: '앱을 쓰기 전에 핵심 몇 가지를 넘겨 보일 때.',
      diff: { 'product-tour': '실제 화면 밖에서 넘기는 장', carousel: '한 번 보고 지나간다' },
      props: { controls: ['button', 'swipe'] },
      labels: { controls: '넘기는 법', button: '다음 버튼', swipe: '밀기' },
      parts: { 장: 'page', 그림: 'image', 점: 'page-dots', 다음: 'next-button', 건너뛰기: 'skip' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => phone(walk(p)),
    },
    {
      id: 'welcome-modal',
      ko: '웰컴 모달',
      en: 'Welcome modal',
      also: ['환영 팝업', '첫 방문 팝업', '시작 안내 창'],
      keywords: [
        '처음 들어오면 뜨는 반가운 창',
        '세 줄 요약과 시작 버튼',
        '가운데 뜨는 안내 창',
        '나중에 단추',
      ],
      use: '첫 방문에 무엇을 할 수 있는지 한 번 알릴 때.',
      diff: { modal: '처음 한 번 반기는 창', walkthrough: '한 장에 다 말한다' },
      props: { size: ['m', 's'] },
      labels: { m: '보통', s: '작게' },
      parts: { 표지: 'mark', 제목: 'title', 요점: 'points', 시작: 'start-button', 나중에: 'later' },
      tokens: [
        'color/ink-3',
        'color/line',
        'type/display',
        'type/body',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'space/5',
        'line/hair',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) =>
        `<div ${attrs('welcome-modal', p, 'ui-layer')} data-static role="dialog" aria-label="환영">${welcomeInner(false)}</div>`,
      stage: (p) => {
        const id = UI.uid('welcome');
        return `<div class="demo-onboarding-row" data-ui="onboarding-welcome"><button type="button" class="demo-mini" data-open="#${id}" aria-label="환영 창 열기"><i data-is="scrim"></i><i data-is="panel" data-at="welcome"></i><i data-is="ink" data-at="welcome-button"></i></button><button type="button" class="ui-button" data-open="#${id}">${icon('log-in')}처음 열기</button><dialog ${attrs('welcome-modal', p, 'ui-layer')} id="${id}" aria-label="환영">${welcomeInner(true)}</dialog></div>`;
      },
    },
    {
      id: 'product-tour',
      ko: '제품 투어',
      en: 'Product tour',
      also: ['기능 투어', '가이드 투어', '인앱 투어'],
      keywords: [
        '화면 위를 차례로 짚는 말풍선',
        '1/3 다음 다음',
        '버튼 둘레에 테두리',
        '실제 화면에서 배우기',
      ],
      use: '실제 화면의 기능 몇 곳을 차례로 짚을 때.',
      diff: {
        'coach-mark': '여러 곳을 차례로 잇는다',
        walkthrough: '실제 화면 위에서 짚는다',
        hotspot: '차례가 정해져 있다',
      },
      props: { state: ['running', 'done'] },
      labels: { running: '도는 중', done: '끝남' },
      parts: {
        '짚은 곳': 'target-ring',
        말풍선: 'step-card',
        차례: 'step-count',
        다음: 'next-button',
      },
      tokens: [
        'color/surface',
        'color/ink-3',
        'color/line',
        'color/scrim',
        'color/accent',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'radius/m',
        'line/hair',
        'shadow/float',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) => tour(p),
    },
    {
      id: 'setup-checklist',
      ko: '시작 체크리스트',
      en: 'Setup checklist',
      also: ['온보딩 체크리스트', '시작하기 목록', '첫 할 일'],
      keywords: ['처음 할 일 네 가지', '몇 개 했나 막대', '지금 할 일에 점', '다 하면 끝나는 목록'],
      use: '처음 해 둘 일을 하나씩 마치게 할 때.',
      diff: {
        checklist: '처음 설정만, 끝나면 접는다',
        checkbox: '눌러 고르지 않고 해서 마친다',
        'step-indicator': '순서 없이 아무거나 먼저',
      },
      props: { state: ['in-progress', 'done'] },
      labels: { 'in-progress': '하는 중', done: '다 함' },
      parts: { 머리: 'header', 진행: 'progress', 단계: 'step', '지금 표시': 'current-mark' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/selected',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'color/accent',
        'color/ok',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'size/hit-touch',
        'radius/s',
        'radius/m',
        'radius/pill',
        'line/hair',
        'motion/fast',
        'motion/slow',
      ],
      wide: true,
      render: (p) => checklist(p),
    },
    {
      id: 'permission-priming',
      ko: '권한 사전 안내',
      en: 'Permission priming',
      also: ['권한 요청 전 안내', '프리 퍼미션', '권한 설명 화면'],
      keywords: [
        '알림을 켜야 하는 까닭',
        '시스템 창 전에 먼저 설명',
        '종 아이콘과 켜기 버튼',
        '나중에 해도 되는 권한',
      ],
      use: '시스템 권한 창 앞에서 까닭을 먼저 말할 때.',
      diff: { modal: '권한 하나의 까닭만 말한다' },
      props: { kind: ['notification', 'camera'] },
      labels: { kind: '권한', notification: '알림', camera: '카메라' },
      parts: { 아이콘: 'icon', 까닭: 'reason', 켜기: 'allow-button', 나중에: 'later' },
      tokens: [
        'color/ground-2',
        'color/hover',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'color/scrim',
        'type/label',
        'type/small',
        'space/2',
        'space/3',
        'size/control-s',
        'radius/m',
        'radius/pill',
        'line/hair',
        'shadow/float',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => phone(priming(p), ' data-size="wide"'),
    },
    {
      id: 'personalization',
      ko: '관심사 선택',
      en: 'Personalization',
      also: ['맞춤 설정', '관심 분야 고르기', '취향 선택'],
      keywords: [
        '관심 있는 것 여러 개 고르기',
        '알약 단추를 눌러 고름',
        '고르면 계속 버튼이 켜짐',
        '첫 화면 맞추기',
      ],
      use: '처음에 몇 가지를 골라 첫 화면을 맞출 때.',
      diff: { 'filter-chips': '한 번 골라 시작을 정한다', 'template-picker': '틀이 아니라 관심사' },
      props: { state: ['empty', 'picked'] },
      labels: { empty: '안 고름', picked: '고름' },
      parts: { 물음: 'question', 보기: 'choice-chip', 계속: 'continue-button' },
      tokens: [
        'color/ink-2',
        'color/ink-3',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
      ],
      wide: true,
      render: (p) => personal(p),
    },
    {
      id: 'template-picker',
      ko: '템플릿 선택',
      en: 'Template picker',
      also: ['템플릿 갤러리', '틀 고르기', '새로 만들기 창'],
      keywords: [
        '빈 문서 또는 틀 고르기',
        '작은 그림 카드 셋',
        '무엇으로 시작할까요',
        '고른 카드가 회색',
      ],
      use: '빈 화면 대신 틀을 골라 시작하게 할 때.',
      diff: {
        'grid-view': '하나를 골라 새로 만든다',
        personalization: '관심사가 아니라 시작할 모양',
      },
      props: { layout: ['grid', 'list'] },
      labels: { layout: '배치', grid: '카드', list: '줄' },
      parts: { 카드: 'template-card', 그림: 'preview', 만들기: 'create-button' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/selected',
        'color/ink-3',
        'color/line',
        'type/label',
        'space/1',
        'space/2',
        'space/3',
        'radius/s',
        'radius/m',
        'line/hair',
      ],
      wide: true,
      render: (p) => tpl(p),
    },
    {
      id: 'hotspot',
      ko: '핫스팟',
      en: 'Hotspot',
      also: ['비컨', '새 기능 점', '깜박이는 점'],
      keywords: [
        '새 기능 옆에 깜박이는 점',
        '누르면 설명이 뜨는 점',
        '세 번 퍼지고 멈추는 점',
        '처음 보는 곳 표시',
      ],
      use: '새 기능을 방해 없이 한 번 알릴 때.',
      diff: {
        tooltip: '눌러야 뜨고 먼저 눈을 끈다',
        'coach-mark': '차례 없이 한 곳만',
        'status-dot': '상태가 아니라 새것',
      },
      props: { state: ['closed', 'open'] },
      labels: { closed: '점만', open: '설명 열림' },
      parts: { 점: 'beacon', 설명: 'callout' },
      tokens: [
        'color/ink-3',
        'color/accent',
        'color/accent-muted',
        'type/label',
        'space/3',
        'radius/pill',
      ],
      wide: true,
      render: (p) => hotspotScreen(p, false),
      stage: (p) => hotspotScreen(p, true),
    },
  ],
};

/* splash sample: a press reopens the app; the mark shows, then the home screen comes */
UI.part('onboarding-splash', (el) => {
  let t = 0; /* at rest the app is closed and the splash shows; a press opens it, the splash leaves, then it closes again */
  const play = () => {
    clearTimeout(t);
    el.classList.remove('is-playing');
    void el.offsetWidth;
    el.classList.add('is-playing');
    t = window.setTimeout(() => el.classList.remove('is-playing'), 3000);
  };
  on(el, 'click', play);
  on(el, 'keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      play();
    }
  });
});

/* walkthrough: next turns the page; the last page starts the app; skip goes straight there */
UI.part('walkthrough', (el) => {
  const track = $('.ui-walkthrough__track', el),
    dots = $$('.ui-walkthrough__dots i', el),
    next = $('.ui-walkthrough__foot .ui-button', el),
    secs = $$('.ui-walkthrough__page', el),
    done = $('.ui-walkthrough__done', el);
  const last = secs.length - 1;
  const show = (n: number) => {
    el.dataset.page = n as any;
    track.style.transform = `translateX(${-n * 100}%)`;
    dots.forEach((d, i) => d.toggleAttribute('data-on', i === n));
    secs.forEach((s, i) => s.setAttribute('aria-hidden', String(i !== n)));
    if (next) next.textContent = n === last ? '시작' : '다음';
  };
  const finish = () => {
    done.hidden = false;
    setTimeout(() => {
      done.hidden = true;
      show(0);
    }, 1400);
  };
  if (next)
    on(next, 'click', () => {
      const n = Number(el.dataset.page);
      n < last ? show(n + 1) : finish();
    });
  on($('.ui-walkthrough__skip', el), 'click', finish);
  let x0: number | null = null;
  on(track, 'pointerdown', (e) => {
    x0 = e.clientX;
  });
  on(track, 'pointerup', (e) => {
    if (x0 === null) return;
    const d = e.clientX - x0,
      n = Number(el.dataset.page);
    x0 = null;
    if (d < -16) n < last ? show(n + 1) : finish();
    else if (d > 16 && n > 0) show(n - 1);
    else if (Math.abs(d) <= 16 && !next)
      n < last ? show(n + 1) : finish(); /* a tap on a swipe-only walkthrough turns too */
  });
  on(el, 'keydown', (e) => {
    const n = Number(el.dataset.page);
    if (e.key === 'ArrowRight' && n < last) show(n + 1);
    if (e.key === 'ArrowLeft' && n > 0) show(n - 1);
  });
});

/* welcome sample: the answer comes as a toast once the dialog has closed */
UI.part('onboarding-welcome', (el) => {
  const d = $('dialog', el);
  let said = '';
  on(d, 'click', (e) => {
    const b = e.target.closest('[data-welcome]');
    if (b) said = b.dataset.welcome;
  });
  on(d, 'close', () => {
    if (said)
      UI.toast(said === 'start' ? '둘러보기를 시작합니다' : '도움말에서 다시 볼 수 있습니다');
    said = '';
  });
});

/* product tour: next moves the ring and the card to the next target; skip or the end closes it */
UI.part('product-tour', (el) => {
  const card = $('.ui-product-tour', el),
    again = $('.demo-onboarding-again', el),
    targets = $$('[data-tour-at]', el);
  let i = 0;
  const show = (n: number) => {
    i = n;
    el.toggleAttribute('data-touring', true);
    targets.forEach((t, k) => t.toggleAttribute('data-tour-target', k === n));
    $('[data-n]', card).textContent = (n + 1) as any;
    $('[data-t]', card).textContent = tourSteps[n]![0];
    $('[data-d]', card).textContent = tourSteps[n]![1];
    $('[data-next]', card).textContent = n === tourSteps.length - 1 ? '마침' : '다음';
    card.style.setProperty('--_at', `${targets[n]!.offsetLeft + targets[n]!.offsetWidth / 2}px`);
  };
  const end = () => {
    card.hidden = true;
    el.removeAttribute('data-touring');
    targets.forEach((t) => t.removeAttribute('data-tour-target'));
    again.hidden = false;
    again.focus();
  };
  on(card, 'click', (e) => {
    if (e.target.closest('[data-skip]')) end();
    else if (e.target.closest('[data-next]')) i < tourSteps.length - 1 ? show(i + 1) : end();
  });
  on(again, 'click', () => {
    card.hidden = false;
    again.hidden = true;
    show(0);
    $('[data-next]', card).focus();
  });
  if (!card.hidden) requestAnimationFrame(() => show(0));
});

/* setup checklist: a press on a step does it; the first open one becomes current; all done says so */
UI.part('setup-checklist', (el) =>
  on(el, 'click', (e) => {
    const row = e.target.closest('.ui-setup-checklist__row');
    if (!row) return;
    const li = row.parentElement;
    if (li.dataset.stepState === 'done') return;
    li.dataset.stepState = 'done';
    row.setAttribute('aria-disabled', 'true');
    const items = $$('.ui-setup-checklist__steps > li', el),
      n = items.filter((x) => x.dataset.stepState === 'done').length;
    items.forEach((x) => {
      if (x.dataset.stepState !== 'done') x.dataset.stepState = 'todo';
    });
    const nextUp = items.find((x) => x.dataset.stepState !== 'done');
    if (nextUp) {
      nextUp.dataset.stepState = 'current';
      $('button', nextUp).focus();
    }
    $('[data-count]', el).textContent = `${n}/${items.length}`;
    if (n === items.length) {
      el.dataset.state = 'done';
      setTimeout(() => {
        /* start again so the sample can be pressed once more */
        items.forEach((x, k) => {
          x.dataset.stepState = k < 2 ? 'done' : k === 2 ? 'current' : 'todo';
          const b = $('button', x);
          if (k < 2) b.setAttribute('aria-disabled', 'true');
          else b.removeAttribute('aria-disabled');
        });
        $('[data-count]', el).textContent = `2/${items.length}`;
        el.dataset.state = 'in-progress';
      }, 2400);
    }
  }),
);

/* permission priming: allow brings the system's own question; later leaves it for another time */
UI.part('permission-priming', (el) => {
  const sys = $('.ui-permission-priming__system', el),
    said = $('.ui-permission-priming__said', el),
    main = $('.ui-permission-priming__foot .ui-button', el);
  let t = 0;
  const say = (text: string) => {
    el.dataset.answered = 'true';
    said.hidden = false;
    said.textContent = text;
    clearTimeout(t);
    t = window.setTimeout(() => {
      el.removeAttribute('data-answered');
      said.hidden = true;
    }, 2400);
  };
  on(main, 'click', () => {
    sys.hidden = false;
    $('[data-answer="yes"]', sys).focus();
  });
  on($('[data-later]', el), 'click', () => say('설정에서 언제든 켤 수 있습니다'));
  on(sys, 'click', (e) => {
    const b = e.target.closest('[data-answer]');
    if (!b) return;
    sys.hidden = true;
    say(b.dataset.answer === 'yes' ? '켰습니다' : '꺼 두었습니다');
    el.focus();
  });
});

/* personalization: chips toggle; the count and the continue button follow */
UI.part('personalization', (el) =>
  on(el, 'click', (e) => {
    const c = e.target.closest('.ui-chip');
    if (c) c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true'));
    const n = $$('.ui-chip[aria-pressed="true"]', el).length,
      go = $('.ui-personalization__q .ui-button', el),
      said = $('.ui-personalization__said', el);
    $('[data-count]', el).textContent = `${n}개 고름`;
    go.disabled = !n;
    go.dataset.state = n ? 'default' : 'disabled';
    el.dataset.state = n ? 'picked' : 'empty';
    if (e.target.closest('.ui-personalization__q .ui-button') && n)
      said.textContent = `${n}개 분야로 맞췄습니다`;
    else if (c) said.textContent = '';
  }),
);

/* template picker: one card at a time; create says what it made */
UI.part('template-picker', (el) => {
  const cards = $$('[role=radio]', el);
  const pick = (c: El) =>
    cards.forEach((x) => {
      x.setAttribute('aria-checked', String(x === c));
      x.tabIndex = x === c ? 0 : -1;
    });
  on(el, 'click', (e) => {
    const c = e.target.closest('[role=radio]');
    if (c) pick(c);
    if (e.target.closest('.ui-template-picker > .ui-button')) {
      const cur = cards.find((x) => x.getAttribute('aria-checked') === 'true');
      UI.toast(`'${$('.ui-template-picker__name', cur).textContent}' 틀로 새 문서를 만들었습니다`);
    }
  });
  on(el, 'keydown', (e) => {
    const i = cards.indexOf(document.activeElement as El),
      k = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[
        e.key
      ];
    if (i < 0 || !k) return;
    e.preventDefault();
    const n = cards[(i + k + cards.length) % cards.length]!;
    pick(n);
    n.focus();
  });
});

/* hotspot: the dot opens its note; "got it" puts the dot away (the sample can bring it back) */
UI.part('hotspot', (el) => {
  const spot = $('.ui-hotspot', el),
    dot = $('.ui-hotspot__dot', el),
    card = $('.ui-hotspot__card', el),
    again = $('.demo-onboarding-again', el);
  const f = UI.float(dot, card, { onOpen: () => $('[data-got-it]', card).focus() });
  on(dot, 'click', f.toggle);
  on($('[data-got-it]', card), 'click', () => {
    f.close(false);
    spot.dataset.state = 'seen';
    spot.hidden = true;
    again.hidden = false;
    again.focus();
  });
  on(again, 'click', () => {
    spot.hidden = false;
    spot.dataset.state = 'closed';
    again.hidden = true;
    dot.focus();
  });
});
