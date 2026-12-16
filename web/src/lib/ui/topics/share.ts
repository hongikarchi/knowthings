/* Topic: 공유 (Share). Registry and behaviour; the look is in share.css.
   Follows the model topics: render(p) draws the component alone, stage() draws it in a
   small piece of a screen and it works when pressed.
   Nothing here leaves the page: a "send" is a toast, a "download" makes no file.
   The address is always example.com; the QR pattern is a drawn sample and does not scan. */
import { UI, type Topic, type El, type Props } from '../ui';
import { copyText } from '../copy';

const { icon, attrs, esc, pic, $, $$, on } = UI;

const link = (code: string) => `https://example.com/s/${code}`;
const shown = (code: string) => `example.com/s/${code}`;

/* copy: ../copy.ts, shared with the other parts that have a copy button */
const copy = copyText;
const say = (ok: boolean, text: string) =>
  UI.toast(ok ? text : '복사하지 못했습니다', { type: ok ? 'success' : 'danger' });

/* ---------- share button ---------- */

const shareButton = (p: Props = {}, more = '') => {
  const v = { type: 'label', glyph: 'tray', state: 'default', ...p };
  return `<button type="button" ${attrs('share-button', v, 'ui-button')}${v.state === 'disabled' ? ' disabled' : ''}${v.type === 'icon-only' ? ' aria-label="공유"' : ''}${more ? ' ' + more : ''}>${icon(v.glyph === 'nodes' ? 'share-nodes' : 'share')}${v.type === 'icon-only' ? '' : '공유'}</button>`;
};

/* ---------- share sheet ---------- */

const targets: [string, string, string][] = [
  ['link', '링크 복사', '링크를 복사했습니다'],
  ['mail', '메일', '메일 쓰기 창을 엽니다'],
  ['message', '메시지', '메시지 창을 엽니다'],
  ['download', '내려받기', '내려받기를 시작합니다'],
];
const sheetInner = (p: Props, live: boolean) => `<span class="ui-bottom-sheet__handle"></span>
    <div class="ui-share-sheet__head"><span class="ui-share-sheet__pic">${pic('plan')}</span><span class="ui-share-sheet__what"><b>1층 평면도</b><span>A-101 / PDF 2.4MB</span></span>${live ? `<button type="button" class="ui-button" data-variant="ghost" data-size="s" data-icon="only" aria-label="닫기" data-close>${icon('close')}</button>` : ''}</div>
    <ul class="ui-share-sheet__targets">${targets
      .map(([g, t, said]) =>
        p.layout === 'list'
          ? `<li><button type="button" class="ui-opt ui-share-sheet__target" data-target="${g}" data-said="${said}">${icon(g)}${t}</button></li>`
          : `<li><button type="button" class="ui-share-sheet__target" data-target="${g}" data-said="${said}"><span class="ui-share-sheet__glyph">${icon(g)}</span><span>${t}</span></button></li>`,
      )
      .join('')}</ul>`;

/* ---------- copy link ---------- */

const copyLink = (p: Props = {}, code = 'a1b2') => {
  const v = { type: 'field', state: 'default', ...p },
    done = v.state === 'copied';
  return v.type === 'button'
    ? `<button type="button" ${attrs('copy-link', v, 'ui-button')} data-ui="copy-link" data-link="${link(code)}">${icon(done ? 'check' : 'link')}<span class="ui-copy-link__label">${done ? '복사됨' : '링크 복사'}</span></button>`
    : `<div ${attrs('copy-link', v)} data-ui="copy-link" data-link="${link(code)}"><input class="ui-copy-link__url" readonly value="${shown(code)}" aria-label="공유 링크"><button type="button" class="ui-copy-link__button">${icon(done ? 'check' : 'copy')}<span class="ui-copy-link__label">${done ? '복사됨' : '복사'}</span></button></div>`;
};

/* ---------- QR code: a drawn sample pattern ----------
   21 x 21 modules like the smallest real code: the three finder squares, the two timing
   lines, and the rest filled from a hash of the text, so the same text always gives the
   same picture. It is not an encoding and a camera does not read it. */
const qrPath = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rnd = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
  const n = 21,
    m = Array.from({ length: n }, () => Array(n).fill(null));
  const finder = (r: number, c: number) => {
    for (let y = -1; y <= 7; y++)
      for (let x = -1; x <= 7; x++) {
        const yy = r + y,
          xx = c + x;
        if (yy < 0 || xx < 0 || yy >= n || xx >= n) continue;
        const ring = Math.max(Math.abs(y - 3), Math.abs(x - 3));
        m[yy]![xx] = ring <= 1 || ring === 3;
      }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);
  for (let i = 8; i < n - 8; i++) {
    m[6]![i] = i % 2 === 0;
    m[i]![6] = i % 2 === 0;
  }
  m[n - 8]![8] = true;
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (m[y]![x] === null) m[y]![x] = rnd() < 0.48;
    for (let x = 0; x < n; x++) {
      if (!m[y]![x]) continue;
      let w = 1;
      while (x + w < n && m[y]![x + w]) w++;
      d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w;
    }
  }
  return d;
};
const qrTile = (code: string) =>
  `<span class="ui-qr-code__tile"><svg viewBox="0 0 21 21" shape-rendering="crispEdges" role="img" aria-label="QR 코드 견본 무늬"><path d="${qrPath(link(code))}"/></svg></span>`;
const qr = (p: Props = {}, code = 'a1b2') => {
  const v = { size: 'm', label: 'true', ...p };
  return `<figure ${attrs('qr-code', v)}>${qrTile(code)}${v.label === 'true' ? `<figcaption class="ui-qr-code__label">${shown(code)}</figcaption>` : ''}</figure>`;
};

/* ---------- invite field ---------- */

const mailChip = (a: string, off?: boolean) =>
  `<span class="ui-chip" data-type="input" data-value="${esc(a)}">${esc(a)}<button type="button" class="ui-chip__remove" aria-label="${esc(a)} 빼기"${off ? ' disabled' : ''}>${icon('close', 's')}</button></span>`;
const inviteField = (p: Props = {}) => {
  const v = { state: 'default', ...p },
    id = UI.uid('invite'),
    off = v.state === 'disabled',
    bad = v.state === 'error';
  return `<div ${attrs('invite-field', v)} data-ui="invite-field"><label class="ui-label" for="${id}">사람 초대</label>
      <div class="ui-invite-field__box">${mailChip('lee@example.com', off)}<input class="ui-invite-field__input" id="${id}" type="text" inputmode="email" autocomplete="off" spellcheck="false" placeholder="메일 주소"${bad ? ' value="lee@exam" aria-invalid="true"' : ''}${off ? ' disabled' : ''}></div>
      <div class="ui-invite-field__foot"><span class="ui-help"${bad ? ' data-tone="error"' : ''} aria-live="polite">${bad ? '메일 주소가 아닙니다' : 'Enter로 더합니다'}</span><button type="button" class="ui-button ui-invite-field__send" data-variant="primary" data-size="s"${off ? ' disabled' : ''}>1명 초대</button></div></div>`;
};

/* ---------- access level ---------- */

const levels: [string, string, string][] = [
  ['view', '보기', 'eye'],
  ['comment', '댓글', 'message'],
  ['edit', '편집', 'edit'],
];
const levelName = (id: string) => (levels.find((l) => l[0] === id) || levels[0]!)[1];
const access = (p: Props = {}, who = '') => {
  const v: Props = { level: 'view', expanded: 'false', state: 'default', ...p },
    still = v.expanded === 'true';
  return `<div ${attrs('access-level', v)}${still ? '' : ' data-ui="menu access-level"'}${who ? ` data-who="${esc(who)}"` : ''}>
      <button type="button" class="ui-access-level__button" aria-haspopup="menu" aria-expanded="${v.open}"${who ? ` aria-label="${esc(who)} 권한: ${levelName(v.level)}"` : ''}${v.state === 'disabled' ? ' disabled' : ''}><span class="ui-access-level__value">${levelName(v.level)}</span>${icon('chevron-down', 's')}</button>
      <div class="ui-float" role="menu" data-align="end"${still ? ' data-static' : ' hidden'}>${levels
        .map(
          ([id, t, g]) =>
            `<button type="button" class="ui-opt" role="menuitemradio" tabindex="-1" aria-checked="${id === v.level}" data-value="${id}">${icon(g)}${t}</button>`,
        )
        .join(
          '',
        )}${who ? `<hr class="ui-sep"><button type="button" class="ui-opt" role="menuitem" tabindex="-1" data-tone="danger" data-value="remove">${icon('close')}권한 없애기</button>` : ''}</div></div>`;
};

/* ---------- embed code ---------- */

const embedLines = (w: string) =>
  `<b>&lt;iframe</b>\n  src=<i>"//example.com/e/a1b2"</i>\n  width=<i>"${w === 'fluid' ? '100%' : '640'}"</i> height=<i>"360"</i><b>&gt;</b>\n<b>&lt;/iframe&gt;</b>`;
const embed = (p: Props = {}, left = '') => {
  const v = { width: 'fixed', state: 'default', ...p },
    done = v.state === 'copied';
  return `<div ${attrs('embed-code', v)} data-ui="embed-code"><div class="ui-embed-code__bar">${left || '<span class="ui-embed-code__lang">HTML</span>'}<button type="button" class="ui-embed-code__copy">${icon(done ? 'check' : 'copy', 's')}<span>${done ? '복사됨' : '복사'}</span></button></div><pre class="ui-embed-code__code" tabindex="0" aria-label="임베드 코드"><code>${embedLines(v.width)}</code></pre></div>`;
};

/* ---------- export menu ---------- */

const formats: [string, string, string][] = [
  ['pdf', 'PDF 문서', 'file-text'],
  ['png', 'PNG 그림', 'image'],
  ['dwg', 'DWG 도면', 'layers'],
];
const exportMenu = (p: Props = {}, align = '') => {
  const v: Props = { expanded: 'false', state: 'default', ...p },
    still = v.expanded === 'true';
  return `<div ${attrs('export-menu', v)}${still ? '' : ' data-ui="menu"'}>
      <button type="button" class="ui-button ui-export-menu__button" aria-haspopup="menu" aria-expanded="${v.open}"${['hover', 'focus'].includes(v.state) ? ` data-state="${v.state}"` : ''}${v.state === 'disabled' ? ' disabled' : ''}>${icon('download')}내보내기${icon('chevron-down', 's')}</button>
      <div class="ui-float" role="menu"${align ? ` data-align="${align}"` : ''}${still ? ' data-static' : ' hidden'}>${formats
        .map(
          ([ext, t, g]) =>
            `<button type="button" class="ui-opt" role="menuitem" tabindex="-1" data-ext="${ext}">${icon(g)}${t}<span class="ui-export-menu__ext">.${ext}</span></button>`,
        )
        .join(
          '',
        )}<hr class="ui-sep"><button type="button" class="ui-opt" role="menuitem" tabindex="-1" data-ext="print">${icon('print')}인쇄<span class="ui-export-menu__ext">Ctrl P</span></button></div></div>`;
};

/* ---------- collaborator avatars ---------- */

const people: [string, string, string, string?][] = [
  ['김', '김 팀장', '보는 중', 'solid'],
  ['이', '이 실장', '고치는 중'],
  ['박', '박 사원', '보는 중'],
];
const rest: [string, string, string][] = [
  ['정', '정 주임', '10분 전'],
  ['최', '최 대리', '어제'],
  ['한', '한 사원', '어제'],
];
const collaborators = (p: Props = {}) => {
  const v = { size: 'm', overflow: 'true', ...p },
    sz = v.size === 's' ? ' data-size="s"' : '';
  return `<div ${attrs('collaborator-avatars', v)} data-ui="collaborator-avatars" role="group" aria-label="함께 보는 사람 ${people.length + (v.overflow === 'true' ? rest.length : 0)}명">${people
    .map(
      ([a, name, doing, tone]) =>
        `<span class="ui-collaborator-avatars__item ui-tooltip-anchor"><span class="ui-avatar ui-collaborator-avatars__face"${sz}${tone ? ` data-tone="${tone}"` : ''} tabindex="0" role="img" aria-label="${name}, ${doing}">${a}</span><span class="ui-tooltip" data-side="bottom" aria-hidden="true">${name} · ${doing}</span></span>`,
    )
    .join('')}${
    v.overflow === 'true'
      ? `<span class="ui-collaborator-avatars__item"><button type="button" class="ui-avatar ui-collaborator-avatars__face ui-collaborator-avatars__more"${sz} aria-haspopup="true" aria-expanded="false" aria-label="${rest.length}명 더 보기">+${rest.length}</button><ul class="ui-float ui-collaborator-avatars__list" data-align="end" aria-label="나머지 사람" hidden>${rest.map(([a, name, when]) => `<li><span class="ui-avatar" data-size="s">${a}</span><span>${name}</span><i>${when}</i></li>`).join('')}</ul></span>`
      : ''
  }</div>`;
};

/* ---------- sample props ---------- */

const mini = (label: string, inner: string, extra = '') =>
  `<button type="button" class="demo-mini" aria-label="${label}" ${extra}>${inner}</button>`;
const row = (html: string) => `<div class="demo-share-row">${html}</div>`;
const opt = (g: string, t: string, said: string, more = '') =>
  `<button type="button" class="ui-opt" role="menuitem" tabindex="-1" data-said="${said}"${more}>${icon(g)}${t}</button>`;

export const share: Topic = {
  id: 'share',
  ko: '공유',
  en: 'Share',
  group: 'parts',
  note: '남에게 보내고 함께 보는 것',
  items: [
    {
      id: 'share-button',
      ko: '공유 버튼',
      en: 'Share button',
      also: ['공유하기', '쉐어 버튼'],
      keywords: [
        '상자에서 화살표가 위로 나가는 그림',
        '점 세 개가 선으로 이어진 그림',
        '남에게 보내는 단추',
        '공유하기 단추',
      ],
      use: '보는 것을 남에게 보내게 할 때.',
      diff: {
        'share-sheet': '여는 단추일 뿐, 판은 따로다',
        'export-menu': '파일이 아니라 사람에게 보낸다',
      },
      props: {
        type: ['label', 'icon-only'],
        glyph: ['tray', 'nodes'],
        state: ['default', 'hover', 'pressed', 'focus', 'disabled'],
      },
      labels: {
        label: '글과 함께',
        'icon-only': '아이콘만',
        glyph: '그림',
        tray: '상자와 화살표',
        nodes: '이어진 점',
      },
      parts: { 아이콘: 'icon', 글: 'label' },
      tokens: ['color/hover', 'size/control'],
      render: (p) => shareButton(p),
      stage:
        () => `<div class="demo-share-card"><span class="demo-share-card__pic">${pic('plan')}</span><div class="demo-share-card__body"><b>1층 평면도</b><span class="demo-share-meta">A-101 / 1:200</span>
          <span class="demo-share-anchor" data-ui="menu share-menu">${shareButton({}, 'aria-haspopup="menu" aria-expanded="false"')}<div class="ui-float" role="menu" hidden>${opt('link', '링크 복사', '링크를 복사했습니다', ' data-copy="true"')}${opt('mail', '메일로 보내기', '메일 쓰기 창을 엽니다')}${opt('message', '메시지로 보내기', '메시지 창을 엽니다')}</div></span></div></div>`,
    },
    {
      id: 'share-sheet',
      ko: '공유 시트',
      en: 'Share sheet',
      also: ['공유 창', '공유하기 시트', '액티비티 뷰'],
      keywords: [
        '공유를 누르면 밑에서 올라오는 판',
        '동그란 아이콘이 줄지어 있는 판',
        '어디로 보낼지 고르는 창',
        '링크 메일 메시지 고르기',
      ],
      use: '어디로 보낼지 고르게 할 때.',
      diff: {
        'bottom-sheet': '바텀시트에 보낼 곳을 담았다',
        'share-button': '단추가 아니라 열리는 판',
        'export-menu': '형식이 아니라 보낼 곳을 고른다',
      },
      props: { layout: ['grid', 'list'] },
      labels: { grid: '동그란 아이콘', list: '줄 목록' },
      parts: { 손잡이: 'handle', '보내는 것': 'preview', '보낼 곳': 'target', 막: 'scrim' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      render: (p) =>
        `<div ${attrs('share-sheet', p, 'ui-layer ui-bottom-sheet')} data-static role="dialog" aria-label="공유">${sheetInner(p, false)}</div>`,
      stage: (p) => {
        const id = UI.uid('share');
        return row(
          mini(
            '공유 시트 열기',
            '<i data-is="scrim"></i><i data-is="panel" data-at="share-panel"></i><i data-at="share-handle"></i>' +
              [0, 1, 2, 3].map((i) => `<i data-at="share-dot" style="--_i:${i}"></i>`).join(''),
            `data-open="#${id}"`,
          ) +
            shareButton({}, `data-open="#${id}"`) +
            `<dialog class="ui-layer ui-bottom-sheet ui-share-sheet demo-fb-sheet" data-layout="grid" id="${id}" aria-label="공유" data-ui="share-sheet">${sheetInner(p, true)}</dialog>`,
        );
      },
    },
    {
      id: 'copy-link',
      ko: '링크 복사',
      en: 'Copy link',
      also: ['주소 복사', 'URL 복사'],
      keywords: [
        '주소 옆 복사 단추',
        '누르면 복사됨으로 바뀜',
        '링크 주소가 적힌 칸',
        '주소 베껴 가기',
      ],
      use: '주소를 한 번에 복사하게 할 때.',
      diff: { 'embed-code': '주소 한 줄만 복사한다', 'share-button': '고를 것 없이 바로 복사한다' },
      props: { type: ['field', 'button'], state: ['default', 'hover', 'focus', 'copied'] },
      labels: { field: '주소와 함께', button: '단추만', copied: '복사됨' },
      parts: { 주소: 'url', '복사 단추': 'copy-button' },
      /* slots: none; the address is a data prop */
      slots: {},
      tokens: [
        'color/ground-2',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/focus',
        'color/ok',
        'type/input-touch',
        'type/label',
        'font/mono',
        'space/2',
        'space/3',
        'size/control',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => copyLink(p),
      stage: () =>
        `<div class="demo-share-stack"><span class="ui-label">공유 링크</span>${copyLink()}<span class="ui-help">${icon('globe', 's')}링크가 있으면 누구나 볼 수 있습니다</span></div>`,
    },
    {
      id: 'qr-code',
      ko: 'QR 코드',
      en: 'QR code',
      also: ['큐알', '큐알 코드'],
      keywords: [
        '네모난 점 무늬',
        '카메라로 찍는 네모',
        '세 귀퉁이에 네모가 있는 무늬',
        '휴대폰으로 여는 코드',
      ],
      use: '휴대폰 카메라로 열게 할 때.',
      more: '여기 그린 무늬는 견본이어서 카메라로 읽히지 않습니다.',
      diff: { 'copy-link': '붙여 넣지 않고 찍어서 연다' },
      props: { size: ['m', 's', 'l'], label: ['true', 'false'] },
      labels: { label: '주소 표시' },
      parts: {
        무늬: 'modules',
        '위치 잡는 네모': 'finder-pattern',
        '둘레 여백': 'quiet-zone',
        주소: 'label',
      },
      tokens: [
        'color/surface',
        'color/ink',
        'color/ink-3',
        'color/line',
        'type/small',
        'font/mono',
        'space/1',
        'radius/s',
        'line/hair',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => qr(p),
      stage: () => {
        const id = UI.uid('qr');
        return `<div class="demo-share-qr" data-ui="share-qr"><button type="button" class="ui-qr-code" data-size="m" data-open="#${id}" aria-label="QR 코드 크게 보기">${qrTile('a1b2')}</button>
          <div class="demo-share-qr__side"><b>휴대폰으로 열기</b><span class="demo-share-meta" data-qr-url>${shown('a1b2')}</span><span class="demo-share-note">견본 무늬, 읽히지 않습니다</span><button type="button" class="ui-button" data-size="s" data-qr-new>${icon('refresh', 's')}새 링크</button></div>
          <dialog class="ui-layer ui-modal" data-size="s" id="${id}" aria-label="QR 코드"><header class="ui-modal__head"><h2>휴대폰으로 열기</h2><button type="button" class="ui-button" data-variant="ghost" data-size="s" data-icon="only" aria-label="닫기" data-close>${icon('close')}</button></header><div class="ui-modal__body demo-share-qr__big">${qr({ size: 'l' })}<p class="demo-share-note">견본 무늬입니다. 실제 제품에서는 주소를 담은 코드가 들어갑니다.</p></div></dialog></div>`;
      },
    },
    {
      id: 'invite-field',
      ko: '초대 입력',
      en: 'Invite field',
      also: ['초대하기', '멤버 초대', '받는 사람 칸'],
      keywords: [
        '메일 주소가 알약으로 바뀌는 칸',
        '여러 사람 주소 넣기',
        '엔터 치면 꼬리표가 됨',
        '초대 보내기',
      ],
      use: '여러 사람을 주소로 초대할 때.',
      diff: {
        'access-level': '사람을 더한다, 권한은 따로',
        chip: '칩을 담는 입력 칸',
        'text-field': '값 여럿이 칩으로 쌓인다',
      },
      props: { state: ['default', 'focus', 'error', 'disabled'] },
      parts: {
        라벨: 'label',
        '주소 칩': 'address-chip',
        입력: 'input',
        도움말: 'helper-text',
        보내기: 'send-button',
      },
      tokens: [
        'color/surface',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'color/focus',
        'color/danger',
        'type/body',
        'type/input-touch',
        'space/1',
        'space/2',
        'size/control',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => inviteField(p),
    },
    {
      id: 'access-level',
      ko: '접근 권한',
      en: 'Access level',
      also: ['권한 설정', '역할 선택', '퍼미션'],
      keywords: [
        '이름 옆 보기 편집 고르기',
        '사람마다 권한 바꾸기',
        '보기 댓글 편집',
        '누가 고칠 수 있는지',
      ],
      use: '사람마다 할 수 있는 일을 정할 때.',
      diff: { 'invite-field': '이미 들어온 사람의 권한', select: '사람 한 줄에 붙는 작은 것' },
      props: {
        level: ['view', 'comment', 'edit'],
        expanded: ['false', 'true'],
        state: ['default', 'hover', 'focus', 'disabled'],
      },
      labels: { level: '권한', view: '보기', comment: '댓글', edit: '편집' },
      parts: { '고른 권한': 'value', 화살표: 'chevron', 목록: 'menu', 항목: 'option' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink-3',
        'color/line',
        'color/focus',
        'type/label',
        'space/1',
        'space/2',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      render: (p) => access(p),
      stage: () => `<ul class="demo-share-people" data-ui="share-people">
          <li><span class="ui-avatar" data-size="s" data-tone="solid">김</span><span class="demo-share-people__name">김 팀장<i>나</i></span><span class="demo-share-people__owner">소유자</span></li>
          <li data-name="이 실장"><span class="ui-avatar" data-size="s">이</span><span class="demo-share-people__name">이 실장</span>${access({ level: 'edit' }, '이 실장')}</li>
          <li data-name="박 사원"><span class="ui-avatar" data-size="s">박</span><span class="demo-share-people__name">박 사원</span>${access({ level: 'view' }, '박 사원')}</li></ul>`,
    },
    {
      id: 'embed-code',
      ko: '임베드 코드',
      en: 'Embed code',
      also: ['퍼가기', '삽입 코드', '소스 코드 복사'],
      keywords: [
        '꺾쇠 글자가 든 상자',
        '다른 사이트에 끼워 넣는 코드',
        '코드 복사 단추',
        '아이프레임',
      ],
      use: '다른 페이지에 끼워 넣게 할 때.',
      diff: { 'copy-link': '주소가 아니라 코드를 준다' },
      props: { width: ['fixed', 'fluid'], state: ['default', 'copied'] },
      labels: { width: '폭', fixed: '고정 폭', fluid: '폭에 맞춤', copied: '복사됨' },
      parts: { 머리줄: 'bar', 코드: 'code-block', '복사 단추': 'copy-button' },
      tokens: [
        'color/ground-2',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/ok',
        'color/info',
        'type/label',
        'type/small',
        'font/mono',
        'space/2',
        'space/3',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => embed(p),
      stage: () =>
        embed(
          {},
          `<div class="ui-segmented-control" data-size="s" role="radiogroup" aria-label="폭" data-ui="radios"><button type="button" role="radio" data-value="fixed" aria-checked="true" tabindex="0">고정</button><button type="button" role="radio" data-value="fluid" aria-checked="false" tabindex="-1">맞춤</button></div>`,
        ),
    },
    {
      id: 'export-menu',
      ko: '내보내기 메뉴',
      en: 'Export menu',
      also: ['익스포트', '다운로드 메뉴', '다른 형식으로 저장'],
      keywords: [
        '누르면 파일 형식이 펼쳐지는 단추',
        'PDF PNG 고르기',
        '아래 화살표가 붙은 내려받기 단추',
        '파일로 저장',
      ],
      use: '어떤 파일로 받을지 고르게 할 때.',
      diff: {
        select: '값이 아니라 할 일을 고른다',
        'dropdown-menu': '옮겨 가지 않고 파일로 낸다',
        'share-sheet': '보낼 곳이 아니라 형식을 고른다',
      },
      props: { expanded: ['false', 'true'], state: ['default', 'hover', 'focus', 'disabled'] },
      parts: { 단추: 'trigger', 목록: 'menu', 형식: 'format-item', 확장자: 'extension' },
      tokens: [
        'color/hover',
        'color/ink-2',
        'color/ink-3',
        'type/small',
        'space/1',
        'space/2',
        'space/4',
      ],
      render: (p) => exportMenu(p),
      stage: () =>
        `<div class="demo-share-file" data-ui="share-export"><div class="demo-share-file__top"><span class="demo-share-file__name">${icon('file')}<b>배치도</b></span>${exportMenu({}, 'end')}</div><p class="demo-share-file__out" aria-live="polite"><span>형식을 골라 파일로 받습니다</span></p></div>`,
    },
    {
      id: 'collaborator-avatars',
      ko: '협업자 아바타',
      en: 'Collaborator avatars',
      also: ['아바타 그룹', '아바타 스택', '참여자 표시', '페이스파일'],
      keywords: [
        '겹쳐진 동그란 얼굴들',
        '더하기 숫자 동그라미',
        '같이 보는 사람들',
        '누가 들어와 있는지',
      ],
      use: '함께 보는 사람을 한눈에 보일 때.',
      diff: { avatar: '여럿을 겹치고 나머지는 +N', 'access-level': '누가 있는지만, 권한은 없다' },
      props: { size: ['m', 's'], overflow: ['true', 'false'] },
      labels: { overflow: '넘침 +N' },
      parts: {
        얼굴: 'avatar',
        넘침: 'overflow-count',
        이름표: 'tooltip',
        '나머지 목록': 'overflow-list',
      },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'type/small',
        'space/2',
        'space/3',
        'size/control-s',
      ],
      render: (p) => collaborators(p),
      stage: () =>
        `<div class="demo-screen demo-share-doc"><div class="demo-share-doc__bar"><span class="demo-share-file__name">${icon('file')}<b>회의록</b></span>${collaborators()}</div><div class="demo-lines"></div></div>`,
    },
  ],
};

/* ---------- behaviour ---------- */

/* copy-link: copies the address, shows "복사됨" on the button for a moment, and confirms with a toast */
UI.part('copy-link', (el) => {
  const self = el.matches('button'),
    b = self ? el : $('.ui-copy-link__button', el),
    field = $('.ui-copy-link__url', el);
  if (el.dataset.state === 'copied') return; /* a still specimen */
  const glyph = b.innerHTML,
    done = icon('check') + '<span class="ui-copy-link__label">복사됨</span>';
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (field) on(field, 'focus', () => field.select());
  on(b, 'click', () => {
    copy(el.dataset.link!).then((ok) => {
      say(ok, '링크를 복사했습니다');
      if (!ok) {
        if (field) {
          field.focus();
          field.select();
        }
        return;
      }
      el.dataset.state = 'copied';
      b.innerHTML = done;
      clearTimeout(timer);
      timer = setTimeout(() => {
        el.dataset.state = 'default';
        b.innerHTML = glyph;
      }, 1600);
    });
  });
});

/* share-sheet: a target does its thing, the sheet goes down, then the toast says what happened */
UI.part('share-sheet', (el) => {
  on(el, 'click', (e) => {
    const t = e.target.closest('.ui-share-sheet__target');
    if (!t) return;
    const did = t.dataset.target === 'link' ? copy(link('a1b2')) : Promise.resolve(true);
    const closed = new Promise((res) => on(el, 'close', res, { once: true }));
    UI.close(el as HTMLDialogElement);
    Promise.all([did, closed]).then(([ok]) => say(ok, t.dataset.said));
  });
  on(el, 'keydown', (e) => {
    const k = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key],
      list = $$('.ui-share-sheet__target', el),
      i = list.indexOf(document.activeElement as El);
    if (!k || i < 0) return;
    e.preventDefault();
    list[(i + k + list.length) % list.length]!.focus();
  });
});

/* share-menu (sample): the menu under the share button; "링크 복사" really copies */
UI.part('share-menu', (el) => {
  on(el, 'ui-pick', (e) => {
    const it = e.detail;
    (it.dataset.copy ? copy(link('a1b2')) : Promise.resolve(true)).then((ok) =>
      say(ok, it.dataset.said),
    );
  });
});

/* share-qr (sample): the code opens large; "새 링크" makes a new address and so a new pattern */
UI.part('share-qr', (el) => {
  const codes = ['a1b2', 'k7m3', 'p4x9', 't2c8'];
  let i = 0;
  on($('[data-qr-new]', el), 'click', () => {
    i = (i + 1) % codes.length;
    const d = qrPath(link(codes[i]!));
    $$('.ui-qr-code__tile', el).forEach((t) => {
      $('path', t).setAttribute('d', d);
      t.classList.remove('is-new');
      void t.offsetWidth;
      t.classList.add('is-new');
    });
    $('[data-qr-url]', el).textContent = shown(codes[i]!);
    $$('.ui-qr-code__label', el).forEach((l) => {
      l.textContent = shown(codes[i]!);
    });
    UI.toast('새 링크를 만들었습니다. 앞의 링크는 닫혔습니다');
  });
});

/* invite-field: Enter, a comma or a space turns what was typed into a chip; Backspace on an
   empty input takes the last chip away; a pasted list is split; a wrong address stays in the
   input with the reason under the field */
UI.part('invite-field', (el) => {
  const box = $('.ui-invite-field__box', el),
    input = $('.ui-invite-field__input', el),
    help = $('.ui-help', el),
    send = $('.ui-invite-field__send', el);
  if (input.disabled) return;
  const hint = 'Enter로 더합니다';
  const chips = () => $$('.ui-chip', box);
  const tell = (text: string, error?: boolean) => {
    help.textContent = text;
    if (error) help.dataset.tone = 'error';
    else delete help.dataset.tone;
    el.dataset.state = error ? 'error' : 'default';
    if (error) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  };
  const sync = () => {
    const n = chips().length;
    send.disabled = !n;
    send.textContent = n ? `${n}명 초대` : '초대';
  };
  const add = (raw: string) => {
    const left: string[] = [];
    let why = '';
    raw
      .split(/[\s,;]+/)
      .filter(Boolean)
      .forEach((a: string) => {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(a)) {
          left.push(a);
          why = '메일 주소가 아닙니다';
        } else if (chips().some((c) => c.dataset.value === a.toLowerCase()))
          why = why || '이미 넣은 주소입니다';
        else input.insertAdjacentHTML('beforebegin', mailChip(a.toLowerCase()));
      });
    input.value = left.join(' ');
    tell(why || hint, !!why);
    sync();
    box.scrollTop = box.scrollHeight;
    return !why;
  };
  on(input, 'keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
      e.preventDefault();
      add(input.value);
    } else if (e.key === 'Backspace' && !input.value) {
      const last = chips().pop();
      if (last) {
        last.remove();
        tell(hint);
        sync();
      }
    }
  });
  on(input, 'paste', (e) => {
    const text = (e.clipboardData || (window as any).clipboardData).getData('text');
    if (!/[\s,;]/.test(text.trim())) return;
    e.preventDefault();
    add(input.value + ' ' + text);
  });
  on(input, 'input', () => {
    if (el.dataset.state === 'error') tell(hint);
  });
  on(input, 'blur', () => {
    if (input.value.trim()) add(input.value);
  });
  on(box, 'click', (e) => {
    const x = e.target.closest('.ui-chip__remove');
    if (x) {
      x.closest('.ui-chip').remove();
      tell(hint);
      sync();
    }
    if (x || e.target === box) input.focus();
  });
  on(send, 'click', () => {
    const n = chips().length;
    if (!n) return;
    chips().forEach((c) => c.remove());
    tell('초대를 보냈습니다');
    sync();
    input.focus();
    UI.toast(`${n}명에게 초대를 보냈습니다`, { type: 'success' });
  });
  if (el.dataset.state !== 'error') sync();
});

/* access-level: the shared menu picks; this keeps the button and the root in step.
   "권한 없애기" is announced as ui-remove for whatever list the control sits in. */
UI.part('access-level', (el) => {
  const b = $('.ui-access-level__button', el),
    val = $('.ui-access-level__value', el);
  on(el, 'ui-pick', (e) => {
    const v = e.detail.dataset.value;
    if (v === 'remove') return el.dispatchEvent(new CustomEvent('ui-remove', { bubbles: true }));
    el.dataset.level = v;
    val.textContent = levelName(v);
    if (el.dataset.who) b.setAttribute('aria-label', `${el.dataset.who} 권한: ${levelName(v)}`);
  });
});

/* share-people (sample): taking a person off the list can be undone from the snackbar */
UI.part('share-people', (el) => {
  on(el, 'ui-remove', (e) => {
    const li = e.target.closest('li');
    li.hidden = true;
    const next = $('li:not([hidden]) .ui-access-level__button', el);
    if (next) next.focus();
    UI.snackbar(`${li.dataset.name}의 권한을 없앴습니다`, {
      action: '되돌리기',
      onAction: () => {
        li.hidden = false;
        $('.ui-access-level__button', li).focus();
      },
    });
  });
});

/* embed-code: the copy button copies the code as text; a width switch in the bar rewrites it */
UI.part('embed-code', (el) => {
  const b = $('.ui-embed-code__copy', el),
    code = $('code', el);
  if (el.dataset.state === 'copied') return; /* a still specimen */
  const glyph = b.innerHTML;
  let timer: ReturnType<typeof setTimeout> | undefined;
  on(b, 'click', () => {
    copy(code.textContent!).then((ok) => {
      say(ok, '코드를 복사했습니다');
      if (!ok) return;
      el.dataset.state = 'copied';
      b.innerHTML = icon('check', 's') + '<span>복사됨</span>';
      clearTimeout(timer);
      timer = setTimeout(() => {
        el.dataset.state = 'default';
        b.innerHTML = glyph;
      }, 1600);
    });
  });
  on(el, 'ui-pick', (e) => {
    el.dataset.width = e.detail.dataset.value;
    code.innerHTML = embedLines(el.dataset.width!);
  });
});

/* share-export (sample): the line under the button says what was made; no file is written */
UI.part('share-export', (el) => {
  const out = $('.demo-share-file__out', el);
  on(el, 'ui-pick', (e) => {
    const ext = e.detail.dataset.ext;
    if (ext === 'print') {
      out.innerHTML = `${icon('print', 's')}<span>인쇄 창으로 보냈습니다</span>`;
      return UI.toast('인쇄 창을 엽니다');
    }
    out.innerHTML = `${icon('check', 's')}<b>배치도.${ext}</b><span>내보냄</span>`;
    UI.toast(`${ext.toUpperCase()} 파일로 내보냈습니다`, { type: 'success' });
  });
});

/* collaborator-avatars: the +N circle opens the list of the people who did not fit */
UI.part('collaborator-avatars', (el) => {
  const b = $('.ui-collaborator-avatars__more', el),
    panel = $('.ui-collaborator-avatars__list', el);
  if (!b || !panel) return;
  const f = UI.float(b, panel);
  on(b, 'click', f.toggle);
});
