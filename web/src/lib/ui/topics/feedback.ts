/* Topic: 알림과 피드백 (Feedback). Registry and behaviour; the look is in feedback.css.
   A model topic: it shows how an overlay is registered. render(p) draws the overlay in place
   (a <div data-static>), stage() draws a small diagram of it on a screen beside the button
   that opens the real one. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, $, $$, on } = UI;
const btn = UI.button;

/* a tiny screen with the overlay drawn on it; as a button it opens the real one */
const mini = (label: string, inner: string, extra = '') =>
  `<button type="button" class="demo-mini" aria-label="${label}" ${extra}>${inner}</button>`;
const row = (html: string) => `<div class="demo-fb-row">${html}</div>`;

const modalInner = (
  static_: boolean,
) => `<header class="ui-modal__head"><h2>새 도면</h2><button type="button" class="ui-button" data-variant="ghost" data-size="s" data-icon="only" aria-label="닫기"${static_ ? '' : ' data-close'}>${icon('close')}</button></header>
    <div class="ui-modal__body"><label class="ui-text-field"><span class="ui-label">이름</span><input class="ui-input" type="text" placeholder="도면 이름"></label></div>
    <footer class="ui-modal__foot">${static_ ? btn({ label: '취소' }) + btn({ variant: 'primary', label: '만들기' }) : `<button type="button" class="ui-button" data-close>취소</button><button type="button" class="ui-button" data-variant="primary" data-close data-toast="도면을 만들었습니다" data-toast-type="success">만들기</button>`}</footer>`;
const alertInner = (
  p: Props,
  static_: boolean,
) => `<h2>${p.tone === 'danger' ? '도면 3장을 지울까요?' : '바뀐 내용을 저장할까요?'}</h2><p>${p.tone === 'danger' ? '지우면 되돌릴 수 없습니다.' : '저장하지 않으면 사라집니다.'}</p>
    <div class="ui-alert-dialog__foot"><button type="button" class="ui-button"${static_ ? '' : ' data-close'}>취소</button><button type="button" class="ui-button" data-variant="${p.tone === 'danger' ? 'danger-filled' : 'primary'}"${static_ ? '' : ` data-close data-toast="${p.tone === 'danger' ? '도면 3장을 지웠습니다' : '저장했습니다'}"`}>${p.tone === 'danger' ? '지우기' : '저장'}</button></div>`;
const sheetInner = (p: Props, static_: boolean) =>
  `<span class="ui-bottom-sheet__handle"></span><p class="ui-bottom-sheet__title">${p.type === 'content' ? '공유 범위' : '공유'}</p>${
    p.type === 'content'
      ? `<p class="ui-bottom-sheet__text">링크를 아는 사람은 누구나 볼 수 있습니다.</p>`
      : (
          [
            ['link', '링크 복사', '링크를 복사했습니다'],
            ['download', 'PDF로 내려받기', 'PDF를 만들고 있습니다'],
            ['mail', '메일로 보내기', '메일 창을 엽니다'],
          ] as [string, string, string][]
        )
          .map(
            ([g, t, said]) =>
              `<button type="button" class="ui-opt"${static_ ? '' : ` data-close data-toast="${said}"`}>${icon(g)}${t}</button>`,
          )
          .join('')
  }`;

export const feedback: Topic = {
  id: 'feedback',
  ko: '알림과 피드백',
  en: 'Feedback',
  group: 'parts',
  note: '일이 어떻게 됐는지 알려 주는 것',
  items: [
    {
      id: 'toast',
      ko: '토스트',
      en: 'Toast',
      also: ['토스트 팝업', '토스트 메시지'],
      keywords: [
        '잠깐 떴다 사라지는 알림',
        '아래에 잠깐 뜨는 작은 판',
        '저장됐습니다 알림',
        '저절로 없어지는 메시지',
      ],
      use: '결과를 잠깐 알리고 스스로 사라질 때.',
      diff: { snackbar: '누를 것이 없다', banner: '스스로 사라진다' },
      props: { type: ['neutral', 'success', 'danger'] },
      parts: { 글: 'message' },
      slots: { children: 'message' },
      tokens: [
        'color/surface',
        'color/ink',
        'color/line',
        'color/ok',
        'color/danger',
        'type/label',
        'space/2',
        'space/4',
        'radius/m',
        'line/hair',
        'shadow/float',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) =>
        `<div ${attrs('toast', p)} data-static role="status">${p.type === 'success' ? icon('check') : p.type === 'danger' ? icon('alert') : ''}<span>${({ neutral: '저장했습니다', success: '저장했습니다', danger: '저장하지 못했습니다' } as Record<string, string>)[p.type]}</span></div>`,
      stage: () =>
        row(
          mini(
            '토스트 띄우기',
            '<i data-is="panel" data-at="toast"></i>',
            'data-toast="저장했습니다" data-toast-type="success"',
          ) +
            `<button type="button" class="ui-button" data-variant="primary" data-toast="저장했습니다" data-toast-type="success">저장</button>`,
        ),
    },
    {
      id: 'snackbar',
      ko: '스낵바',
      en: 'Snackbar',
      also: ['스낵바 알림'],
      keywords: [
        '되돌리기가 붙은 알림',
        '아래 작은 판에 단추',
        '실행 취소 알림',
        '잠깐 뜨는 알림에 버튼',
      ],
      use: '잠깐 알리면서 되돌리기 같은 버튼을 줄 때.',
      diff: { toast: '버튼이 하나 붙는다' },
      props: { 'has-action': ['true', 'false'] },
      labels: { 'has-action': '버튼' },
      parts: { 글: 'message', 버튼: 'action' },
      slots: { children: 'message', props: ['action'] },
      tokens: [
        'color/surface',
        'color/ink',
        'color/line',
        'color/cta',
        'color/cta-hover',
        'color/on-cta',
        'type/label',
        'type/small',
        'space/2',
        'space/3',
        'space/4',
        'space/5',
        'radius/s',
        'radius/m',
        'line/hair',
        'shadow/float',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      wide: true,
      render: (p) =>
        `<div ${attrs('snackbar', p)} data-static role="status"><span>도면 1장을 지웠습니다</span>${p['has-action'] === 'true' ? '<button type="button" class="ui-snackbar__action">되돌리기</button>' : ''}</div>`,
      stage: () => {
        const a =
          'data-snackbar="도면 1장을 지웠습니다" data-snackbar-action="되돌리기" data-snackbar-done="되돌렸습니다"';
        return row(
          mini(
            '스낵바 띄우기',
            '<i data-is="panel" data-at="snackbar"></i><i data-is="ink" data-at="snackbar-action"></i>',
            a,
          ) + `<button type="button" class="ui-button" ${a}>${icon('trash')}지우기</button>`,
        );
      },
    },
    {
      id: 'banner',
      ko: '배너',
      en: 'Banner',
      also: ['얼럿', '인라인 알림', '공지 띠'],
      keywords: [
        '화면 위쪽에 남아 있는 알림 띠',
        '닫기 전까지 있는 알림',
        '왼쪽에 색 줄이 있는 상자',
      ],
      use: '닫기 전까지 화면에 남는 중요한 알림.',
      rules: [
        '조용한 바탕은 소식과 성공을 알릴 때 쓴다.',
        '색 바탕은 사람이 무언가 해야 하거나 일이 실패했는데 그냥 지나칠 수 있을 때 쓴다.',
        '색 바탕의 배너를 여러 개 쌓지 않는다.',
        '답해야 사라지는 알림에는 닫기를 두지 않고 버튼을 둔다.',
      ],
      diff: { toast: '스스로 사라지지 않는다' },
      props: {
        type: ['info', 'success', 'warn', 'danger'],
        ground: ['quiet', 'tinted'],
        'has-action': ['true', 'false'],
        closable: ['true', 'false'],
      },
      labels: {
        ground: '바탕',
        quiet: '조용하게',
        tinted: '상태 색',
        'has-action': '버튼',
        closable: '닫기',
      },
      parts: { 아이콘: 'icon', 글: 'message', 덧말: 'detail', 버튼: 'action', 닫기: 'dismiss' },
      slots: { children: 'message', props: ['detail', 'action'] },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/ink-4',
        'color/line',
        'color/ok',
        'color/warn',
        'color/danger',
        'color/info',
        'color/ok-subtle',
        'color/warn-subtle',
        'color/danger-subtle',
        'color/info-subtle',
        'space/3',
        'space/4',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) =>
        `<div ${attrs('banner', { ...p, closable: p.closable === 'false' ? 'false' : undefined })} role="status" data-ui="banner">${icon(({ info: 'info', success: 'check-circle', warn: 'alert', danger: 'x-circle' } as Record<string, string>)[p.type]!)}<p class="ui-banner__text"><b>${({ info: '새 판이 있습니다', success: '제출을 마쳤습니다', warn: '마감이 하루 남았습니다', danger: '저장하지 못했습니다' } as Record<string, string>)[p.type]}</b>${p['has-action'] === 'true' ? `<button type="button" class="ui-banner__action" data-toast="${({ info: '새 판으로 바꿨습니다', success: '접수증을 엽니다', warn: '남은 일을 엽니다', danger: '다시 저장했습니다' } as Record<string, string>)[p.type]}">${({ info: '새로 고침', success: '접수증 보기', warn: '남은 일 보기', danger: '다시 시도' } as Record<string, string>)[p.type]}</button>` : `<span>${({ info: '곧 자동으로 바뀝니다.', success: '접수 번호 0412', warn: '내일 18시에 닫힙니다.', danger: '연결을 확인해 주세요.' } as Record<string, string>)[p.type]}</span>`}</p>${p.closable === 'false' ? '' : `<button type="button" class="ui-banner__close" aria-label="닫기">${icon('close', 's')}</button>`}</div>`,
      stage: () =>
        `<div style="width:100%;display:grid;place-items:center;min-height:3.75rem" data-ui="banner-demo">${UI.items.get('banner')!.render!({ type: 'info', 'has-action': 'true' })}<button type="button" class="ui-link" hidden>배너 다시 보기</button></div>`,
    },
    {
      id: 'inline-error',
      ko: '인라인 오류',
      en: 'Inline error',
      also: ['에러 메시지', '유효성 검사', '인라인 메시지'],
      keywords: ['입력 칸 밑 빨간 글씨', '틀렸다고 알려 주는 글', '칸 테두리가 빨갛게'],
      use: '입력 칸 바로 아래에서 틀린 곳을 알릴 때.',
      diff: { toast: '틀린 칸 옆에 남아 있다' },
      props: { type: ['error', 'success', 'hint'] },
      labels: { hint: '도움말' },
      parts: { 글: 'message' },
      slots: { children: 'message' },
      tokens: ['color/ink-3', 'color/ok', 'color/danger', 'type/body', 'space/1'],
      render: (p) =>
        `<span ${attrs('inline-error', p)}>${p.type === 'error' ? icon('alert', 's') : p.type === 'success' ? icon('check', 's') : ''}${({ error: '주소에 @가 빠졌습니다', success: '쓸 수 있는 주소입니다', hint: '답장 받을 주소' } as Record<string, string>)[p.type]}</span>`,
      stage: () =>
        `<label class="ui-text-field" data-ui="validate-email"><span class="ui-label">메일</span><input class="ui-input" type="email" value="kim.studio" aria-invalid="true" autocomplete="off"><span class="ui-inline-error" data-type="error" aria-live="polite">${icon('alert', 's')}주소에 @가 빠졌습니다</span></label>`,
    },
    {
      id: 'badge',
      ko: '뱃지',
      en: 'Badge',
      also: ['배지', '알림 점', '카운트'],
      keywords: ['동그라미 안의 숫자', '종 위의 숫자', '새 소식 점', '안 읽은 수'],
      use: '새 소식의 수나 상태를 작은 점으로 알릴 때.',
      diff: {
        tag: '글이 아니라 수나 점',
        chip: '누르지 않는다',
        'status-count': '상태 이름 없이 수만, 누르지 않는다',
      },
      props: { type: ['count', 'dot'], tone: ['strong', 'neutral', 'danger'] },
      labels: { count: '수', dot: '점', strong: '진하게', danger: '오류' },
      parts: { 수: 'count' },
      slots: { children: 'count' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/ink-2',
        'color/ink-3',
        'color/cta',
        'color/on-cta',
        'color/danger',
        'type/small',
        'radius/pill',
      ],
      render: (p) => `<span ${attrs('badge', p)}>${p.type === 'count' ? '3' : ''}</span>`,
      stage: () =>
        row(
          `<span class="ui-badge-anchor" data-ui="badge-read"><button type="button" class="ui-button" data-icon="only" aria-label="알림 3개">${icon('bell')}</button><span class="ui-badge" data-type="count">3</span></span><span style="display:inline-flex;align-items:center;gap:0.375rem">받은 요청<span class="ui-badge" data-type="count" data-tone="neutral">12</span></span><span class="ui-badge-anchor"><span class="ui-avatar">박</span><span class="ui-badge" data-type="dot" data-tone="danger"></span></span>`,
        ),
    },
    {
      id: 'tooltip',
      ko: '툴팁',
      en: 'Tooltip',
      also: ['말풍선', '도움말 풍선'],
      keywords: ['마우스를 올리면 뜨는 작은 글', '아이콘 설명', '검은 말풍선'],
      use: '아이콘의 뜻을 짧게 알려 줄 때. 올리면 뜬다.',
      diff: { popover: '글만 있고 누를 것이 없다', 'coach-mark': '올려야 뜬다' },
      props: { side: ['top', 'bottom', 'right', 'left'] },
      parts: { 글: 'label' },
      slots: { children: 'label' },
      tokens: ['color/cta', 'color/on-cta', 'type/small', 'space/3', 'radius/s', 'motion/fast'],
      render: (p) => `<span ${attrs('tooltip', p)} data-static role="tooltip">내려받기</span>`,
      stage: () =>
        `<div class="demo-fb-row" style="align-self:flex-end;padding-bottom:0.5rem" data-ui="tooltips">${(
          [
            ['download', '내려받기'],
            ['share', '공유'],
            ['trash', '지우기'],
          ] as [string, string][]
        )
          .map(([g, t], i) => {
            const id = UI.uid('tip');
            return `<span class="ui-tooltip-anchor"><button type="button" class="ui-button" data-icon="only" aria-describedby="${id}" aria-label="${t}">${icon(g)}</button><span class="ui-tooltip" data-side="top" role="tooltip" id="${id}"${i === 0 ? ' data-show="true"' : ''}>${t}</span></span>`;
          })
          .join('')}</div>`,
    },
    {
      id: 'popover',
      ko: '팝오버',
      en: 'Popover',
      also: ['플라이아웃', '말풍선 창'],
      keywords: ['누른 자리 옆에 뜨는 작은 창', '꼬리 달린 상자', '뒤는 그대로 보이는 창'],
      use: '누른 자리 옆에 작은 판을 띄울 때.',
      diff: { modal: '뒤 화면을 막지 않는다', tooltip: '눌러서 열고, 안에 누를 것이 있다' },
      props: { side: ['bottom', 'top'] },
      parts: { 판: 'panel', 꼬리: 'arrow' },
      slots: { children: 'panel' },
      tokens: [
        'type/body',
        'type/input-touch',
        'type/label',
        'font/mono',
        'space/2',
        'space/3',
        'space/4',
      ],
      render: (p) =>
        `<div ${attrs('popover', p, 'ui-float')} data-static role="dialog" aria-label="공유"><p class="ui-popover__title">링크로 공유</p><div class="ui-popover__row"><input class="ui-input" readonly value="example.com/s/a1b2" aria-label="공유 링크"><button type="button" class="ui-button" data-icon="only" aria-label="복사">${icon('copy')}</button></div></div>`,
      stage: () =>
        `<span class="ui-popover-anchor" data-ui="popover"><button type="button" class="ui-button" aria-expanded="false" aria-haspopup="dialog">${icon('share')}공유</button><div class="ui-float ui-popover" data-side="bottom" role="dialog" aria-label="공유" hidden><p class="ui-popover__title">링크로 공유</p><div class="ui-popover__row"><input class="ui-input" readonly value="example.com/s/a1b2" aria-label="공유 링크"><button type="button" class="ui-button" data-icon="only" aria-label="복사" data-ui="copy">${icon('copy')}</button></div><label class="ui-switch"><input type="checkbox" role="switch" checked><span class="ui-switch__track"></span><span>보기만 허용</span></label></div></span>`,
    },
    {
      id: 'modal',
      ko: '모달',
      en: 'Modal',
      also: ['팝업', '모달 창', '레이어 팝업'],
      keywords: ['화면 가운데 뜨는 창', '뒤가 어두워지는 창', '팝업 창', '닫아야 넘어가는 창'],
      use: '뒤 화면을 막고 한 가지 일에 붙잡아 둘 때. 큰 것(l)은 바뀐 내용을 담는다.',
      diff: { popover: '뒤 화면을 막는다', 'alert-dialog': '안에서 일을 한다 (입력, 고르기)' },
      props: { size: ['m', 's', 'l'] },
      parts: { 막: 'scrim', 머리: 'header', 몸: 'body', 발: 'footer', 닫기: 'close' },
      slots: { children: 'body', props: ['header', 'footer'] },
      tokens: [
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/scrim',
        'type/title',
        'space/2',
        'space/3',
        'space/4',
        'space/5',
        'radius/m',
        'line/hair',
        'motion/slow',
        'motion/ease',
        'screen/aside',
      ],
      render: (p) =>
        `<div ${attrs('modal', p, 'ui-layer')} data-static role="dialog" aria-label="새 도면">${modalInner(true)}</div>`,
      stage: () => {
        const id = UI.uid('modal');
        return row(
          mini(
            '모달 열기',
            '<i data-is="scrim"></i><i data-is="panel" data-at="modal"></i><i data-is="ink" data-at="modal-button"></i>',
            `data-open="#${id}"`,
          ) +
            `<button type="button" class="ui-button" data-open="#${id}">${icon('plus')}새 도면</button><dialog class="ui-layer ui-modal" id="${id}" aria-label="새 도면">${modalInner(false)}</dialog>`,
        );
      },
    },
    {
      id: 'alert-dialog',
      ko: '다이얼로그',
      en: 'Alert dialog',
      also: ['얼럿', '컨펌 창', '확인 창'],
      keywords: ['정말 지울까요 창', '확인 취소만 있는 작은 창', '되묻는 창'],
      use: '짧게 묻고 답을 받아야 넘어갈 때. 지울지 되묻는 창(tone=danger)에서 지우기를 실행하는 버튼만 빨갛게 채운 버튼(button의 danger-filled)이다.',
      diff: { modal: '묻기만 한다. 답해야 닫힌다' },
      props: { tone: ['danger', 'neutral'] },
      parts: { 막: 'scrim', 제목: 'title', 글: 'message', 버튼: 'actions' },
      slots: { children: 'message', props: ['title', 'actions'] },
      tokens: [
        'color/ink',
        'color/ink-3',
        'color/on-cta',
        'color/danger',
        'type/title',
        'space/2',
        'space/4',
        'space/5',
        'radius/m',
      ],
      render: (p) =>
        `<div ${attrs('alert-dialog', p, 'ui-layer')} data-static role="alertdialog" aria-label="확인">${alertInner(p, true)}</div>`,
      stage: (p) => {
        const id = UI.uid('alert');
        return row(
          mini(
            '다이얼로그 열기',
            '<i data-is="scrim"></i><i data-is="panel" data-at="alert"></i><i data-is="accent" data-at="alert-button"></i>',
            `data-open="#${id}"`,
          ) +
            `<button type="button" class="ui-button" data-variant="danger" data-open="#${id}">${icon('trash')}지우기</button><dialog class="ui-layer ui-alert-dialog" data-tone="danger" data-strict="true" id="${id}" role="alertdialog" aria-label="도면 지우기">${alertInner(p, false)}</dialog>`,
        );
      },
    },
    {
      id: 'bottom-sheet',
      ko: '바텀시트',
      en: 'Bottom sheet',
      also: ['액션시트', '하단 시트'],
      keywords: [
        '밑에서 올라오는 판',
        '아래에서 올라오는 창',
        '손잡이 달린 판',
        '휴대폰 아래 메뉴',
      ],
      use: '모바일에서 아래에서 올라오는 판.',
      diff: { drawer: '옆이 아니라 아래에서 올라온다', modal: '화면 아래에 붙는다' },
      props: { type: ['actions', 'content'] },
      labels: { actions: '할 일 목록', content: '내용' },
      parts: { 손잡이: 'handle', 제목: 'title', 몸: 'body', 막: 'scrim' },
      slots: { children: 'body', props: ['title'] },
      tokens: [
        'color/press',
        'color/ink-3',
        'type/title',
        'space/1',
        'space/2',
        'space/3',
        'size/hit-touch',
        'radius/m',
        'radius/pill',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) =>
        `<div ${attrs('bottom-sheet', p, 'ui-layer')} data-static role="dialog" aria-label="공유">${sheetInner(p, true)}</div>`,
      stage: (p) => {
        const id = UI.uid('sheet');
        return row(
          mini(
            '바텀시트 열기',
            '<i data-is="scrim"></i><i data-is="panel" data-at="sheet"></i><i data-at="sheet-handle"></i>',
            `data-open="#${id}"`,
          ) +
            `<button type="button" class="ui-button" data-open="#${id}">${icon('share')}공유</button><dialog class="ui-layer ui-bottom-sheet demo-fb-sheet" id="${id}" aria-label="공유">${sheetInner(p, false)}</dialog>`,
        );
      },
    },
    {
      id: 'coach-mark',
      ko: '코치마크',
      en: 'Coach mark',
      also: ['온보딩 가이드', '튜토리얼', '투어'],
      keywords: [
        '처음에 기능을 짚어 주는 말풍선',
        '화면이 어두워지고 한 곳만 밝게',
        '1/3 다음',
        '사용법 안내',
      ],
      use: '처음 온 사람에게 기능을 하나씩 짚어 줄 때.',
      diff: { tooltip: '먼저 나타나고 차례가 있다' },
      props: { side: ['bottom', 'top'] },
      parts: { '밝힌 곳': 'spotlight', 말풍선: 'callout', 차례: 'step', '깜박이는 점': 'beacon' },
      tokens: [
        'color/surface',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'color/scrim',
        'color/accent',
        'color/accent-muted',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'space/4',
        'radius/s',
        'radius/m',
        'line/hair',
        'shadow/float',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) =>
        `<div ${attrs('coach-mark', p)} role="dialog" aria-label="안내"><p class="ui-coach-mark__step">1 / 3</p><p class="ui-coach-mark__title">이름으로 찾기</p><p class="ui-coach-mark__text">우리말이나 영어 이름을 치면 걸러집니다.</p><div class="ui-coach-mark__foot">${btn({ variant: 'ghost', size: 's', label: '건너뛰기' })}${btn({ variant: 'primary', size: 's', label: '다음' })}</div></div>`,
      stage:
        () => `<div class="demo-fb-coach" data-ui="coach-tour"><span class="ui-coach-beacon"><button type="button" class="ui-button" data-icon="only" aria-label="둘러보기 시작" data-coach-start>${icon('search')}</button></span><div class="ui-coach-mark" data-side="bottom"><p class="ui-coach-mark__step">1 / 3</p><p class="ui-coach-mark__title">이 화면 둘러보기</p><div class="ui-coach-mark__foot"><button type="button" class="ui-button" data-variant="primary" data-size="s" data-coach-start>시작</button></div></div>
          <ol hidden><li data-target="[data-tour=search]"><b>이름이나 생김새로 찾기</b><span>우리말, 영어, "밑에서 올라오는 판" 같은 생김새로 찾습니다.</span></li><li data-target="[data-tour=tree]"><b>주제로 좁히기</b><span>주제를 누르면 그 묶음만 보입니다.</span></li><li data-target="[data-tour=inspector]"><b>종류와 상태 바꿔 보기</b><span>칸을 고르면 여기서 속성을 바꿔 볼 수 있습니다.</span></li></ol></div>`,
    },
  ],
};

/* banner: the cross hides it; in the sample a link brings it back */
UI.part('banner', (el) =>
  on(el, 'click', (e) => {
    if (e.target.closest('.ui-banner__close')) {
      el.hidden = true;
      el.dispatchEvent(new CustomEvent('ui-dismiss', { bubbles: true }));
    }
  }),
);
UI.part('banner-demo', (el) => {
  const back = $(':scope > .ui-link', el);
  on(el, 'ui-dismiss', () => {
    back.hidden = false;
    back.focus();
  });
  on(back, 'click', () => {
    $('.ui-banner', el).hidden = false;
    back.hidden = true;
  });
});

/* validate-email (sample): the message under the field follows what is typed */
UI.part('validate-email', (el) => {
  const input = $('input', el),
    msg = $('.ui-inline-error', el);
  const say = (type: string, text: string, glyph?: string) => {
    msg.dataset.type = type;
    msg.innerHTML = (glyph ? icon(glyph, 's') : '') + text;
    input.setAttribute('aria-invalid', String(type === 'error'));
  };
  on(input, 'input', () => {
    const v = input.value.trim();
    if (!v) say('hint', '답장 받을 주소');
    else if (!v.includes('@')) say('error', '주소에 @가 빠졌습니다', 'alert');
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v))
      say('error', '@ 뒤를 마저 적어 주세요', 'alert');
    else say('success', '쓸 수 있는 주소입니다', 'check');
  });
});

/* badge-read (sample): pressing the bell reads the news; pressing again brings one back */
UI.part('badge-read', (el) => {
  const badge = $('.ui-badge', el),
    b = $('button', el);
  on(b, 'click', () => {
    badge.hidden = !badge.hidden;
    if (!badge.hidden) badge.textContent = '1';
    b.setAttribute('aria-label', badge.hidden ? '알림 없음' : '알림 1개');
  });
});

/* tooltips: Escape hides an open tooltip; the pinned first one lets go once anything is hovered */
UI.part('tooltips', (el) => {
  const unpin = () => $$('[data-show]', el).forEach((t) => t.removeAttribute('data-show'));
  on(el, 'pointerover', (e) => {
    if (e.target.closest('.ui-tooltip-anchor')) unpin();
  });
  on(el, 'focusin', unpin);
  on(el, 'keydown', (e) => {
    if (e.key === 'Escape') {
      const a = e.target.closest('.ui-tooltip-anchor');
      if (a) {
        a.dataset.off = 'true';
        on(a, 'pointerleave', () => delete a.dataset.off, { once: true });
        on(a, 'focusout', () => delete a.dataset.off, { once: true });
      }
    }
  });
});

/* popover: a button that opens a .ui-float panel with things to press inside */
UI.part('popover', (el) => {
  const b = $('[aria-haspopup]', el),
    panel = $('.ui-popover', el);
  const f = UI.float(b, panel, {
    onOpen: () => {
      const first = $('input, button', panel);
      if (first) first.focus();
    },
  });
  on(b, 'click', f.toggle);
});

/* copy: copies the value of the field beside it and shows a tick for a moment */
UI.part('copy', (el) => {
  const glyph = el.innerHTML;
  on(el, 'click', () => {
    const field = el.parentElement!.querySelector('input');
    try {
      if (navigator.clipboard && field) navigator.clipboard.writeText(field.value).catch(() => {});
    } catch (e) {
      /* not allowed here */
    }
    el.innerHTML = icon('check');
    setTimeout(() => {
      el.innerHTML = glyph;
    }, 1200);
  });
});

/* coach-tour: steps come from the hidden <ol>; each <li data-target> names what to point at */
UI.part('coach-tour', (el) => {
  const steps = $$('ol > li', el)
    .map((li) => ({
      target: li.dataset.target!,
      title: $('b', li).textContent,
      text: $('span', li).textContent,
    }))
    .filter((s) => $(s.target));
  let dlg: HTMLDialogElement,
    hole: El,
    card: El,
    i = 0,
    opener: El;
  const place = () => {
    const t = $(steps[i]!.target);
    if (!t) return;
    const r = t.getBoundingClientRect(),
      pad = 6,
      gap = 12;
    Object.assign(hole.style, {
      left: r.left - pad + 'px',
      top: r.top - pad + 'px',
      width: r.width + pad * 2 + 'px',
      height: Math.min(r.height, innerHeight - r.top - pad) + pad * 2 + 'px',
    });
    const c = card.getBoundingClientRect();
    const below = r.bottom + pad + gap + c.height < innerHeight;
    const beside = !below && r.top - pad - gap - c.height < 0;
    const x = beside
      ? r.left > innerWidth / 2
        ? r.left - pad - gap - c.width
        : r.right + pad + gap
      : Math.max(16, Math.min(r.left - pad, innerWidth - c.width - 16));
    const y = beside
      ? Math.max(16, r.top)
      : below
        ? r.bottom + pad + gap
        : r.top - pad - gap - c.height;
    card.style.left = x + 'px';
    card.style.top = y + 'px';
    card.dataset.side = below || beside ? 'bottom' : 'top';
    card.style.setProperty(
      '--_at',
      beside ? '-99rem' : Math.max(12, Math.min(r.left + r.width / 2 - x, c.width - 12)) + 'px',
    );
  };
  const show = (n: number) => {
    i = n;
    $('.ui-coach-mark__step', card).textContent = `${i + 1} / ${steps.length}`;
    $('.ui-coach-mark__title', card).textContent = steps[i]!.title;
    $('.ui-coach-mark__text', card).textContent = steps[i]!.text;
    $('[data-next]', card).textContent = i === steps.length - 1 ? '마침' : '다음';
    const t = $(steps[i]!.target);
    if (t) t.scrollIntoView({ block: 'nearest' });
    place();
  };
  const build = () => {
    dlg = document.createElement('dialog');
    dlg.className = 'ui-coach-tour';
    dlg.innerHTML = `<div class="ui-coach-tour__hole"></div><div class="ui-coach-mark" data-side="bottom"><p class="ui-coach-mark__step"></p><p class="ui-coach-mark__title"></p><p class="ui-coach-mark__text"></p><div class="ui-coach-mark__foot"><button type="button" class="ui-button" data-variant="ghost" data-size="s" data-skip>건너뛰기</button><button type="button" class="ui-button" data-variant="primary" data-size="s" data-next>다음</button></div></div>`;
    el.append(dlg);
    hole = $('.ui-coach-tour__hole', dlg);
    card = $('.ui-coach-mark', dlg);
    on(dlg, 'click', (e) => {
      if (e.target.closest('[data-skip]')) dlg.close();
      else if (e.target.closest('[data-next]')) i < steps.length - 1 ? show(i + 1) : dlg.close();
    });
    on(dlg, 'close', () => {
      removeEventListener('resize', place);
      removeEventListener('scroll', place, true);
      if (opener) opener.focus();
    });
  };
  on(el, 'click', (e) => {
    opener = e.target.closest('[data-coach-start]');
    if (!opener || !steps.length) return;
    if (!dlg) build();
    dlg.showModal();
    addEventListener('resize', place);
    addEventListener('scroll', place, true);
    show(0);
    $('[data-next]', card).focus();
  });
});
