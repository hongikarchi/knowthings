/* Topic: 상태 표시 (Indicators). Registry and behaviour; the look is in indicators.css.
   Small marks that say where you are or what state something is in. A state colour always comes
   with a word or a sign; the point colour appears only on the live dot (something is happening now). */
import { UI, type Topic, type El, type Props } from '../ui';
import { groupNumber } from '../number-text';

const { icon, attrs, $, $$, on } = UI;
const btn = UI.button;

const dots = (p: Props, n = 4, at = 0) =>
  `<div ${attrs('page-dots', p)} role="tablist" aria-label="쪽">${Array.from({ length: n }, (_, i) => `<button type="button" role="tab" aria-selected="${i === at}" aria-label="${i + 1}쪽"></button>`).join('')}</div>`;

const statusWords: Record<string, string> = {
  ok: '동기화됨',
  warn: '연결 중',
  danger: '끊김',
  neutral: '꺼짐',
};
const statusDot = (p: Props, word?: string) =>
  `<span ${attrs('status-dot', p)}><i aria-hidden="true"></i>${word || statusWords[p.tone]}</span>`;

const typing = (p: Props) =>
  `<span ${attrs('typing-indicator', p)} role="status" aria-label="입력 중"><i></i><i></i><i></i></span>`;

const live = (p: Props) =>
  `<span ${attrs('live-indicator', p)}><i aria-hidden="true"></i>${p.state === 'paused' ? '멈춤' : '실시간'}</span>`;

/* a half ring: --_at is the value in percent; the tick marks the limit */
const tick = (max: number) => {
  const a = Math.PI * (1 - max / 100),
    pt = (r: number) => [(50 + r * Math.cos(a)).toFixed(1), (50 - r * Math.sin(a)).toFixed(1)];
  const [x1, y1] = pt(36),
    [x2, y2] = pt(48);
  return `<line class="ui-gauge__limit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
};
const gauge = (p: Props, v = 54, max = 60, name = '건폐율') => {
  const over = v > max;
  return `<div ${attrs('gauge', p)} role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-label="${name}" style="--_at:${v};--_max:${max}"${over ? ' data-over' : ''}>
      <svg viewBox="0 0 100 56" aria-hidden="true"><path class="ui-gauge__track" d="M8 50a42 42 0 0 1 84 0" pathLength="100"/><path class="ui-gauge__value" d="M8 50a42 42 0 0 1 84 0" pathLength="100"/>${tick(max)}</svg>
      <span class="ui-gauge__read"><b class="ui-tabular" data-v>${v}%</b><small>${over ? `${icon('x-circle', 's')}한도 ${max}% 초과` : `한도 ${max}%`}</small></span></div>`;
};

/* a linear meter: a value against a limit or a target on a straight track. --_at is the value and
   --_max the limit or target, both in percent of the track; the tick marks the limit or target.
   Past a limit the fill turns the danger colour and the note says so with a cross; reaching a target
   the note says so with a tick. The value and the bound are grouped by threes (12,480㎡); the note's words are the
   caller's to replace (a React prop), the sign before them stays. */
const meterWords = (bound: string, over: boolean, max: string) =>
  `${bound === 'target' ? '목표' : '한도'} ${max}${over ? (bound === 'target' ? ' 도달' : ' 초과') : ''}`;
const meterNote = (bound: string, over: boolean, max: string) =>
  `${over ? icon(bound === 'target' ? 'check-circle' : 'x-circle', 's') : ''}${meterWords(bound, over, max)}`;
const linearMeter = (
  p: Props,
  { name = '건폐율', v = 54, max = 60, unit = '%', scale = 100 } = {},
) => {
  const m = { layout: 'stacked', bound: 'limit', state: 'under', ...p };
  const over = m.state === 'over';
  const bound = groupNumber(max) + unit;
  return `<div ${attrs('linear-meter', m)} role="meter" aria-valuemin="0" aria-valuemax="${scale}" aria-valuenow="${v}" aria-valuetext="${groupNumber(v)}${unit}, ${meterWords(m.bound, over, bound)}" aria-label="${name}" style="--_at:${Math.min(100, (v / scale) * 100)}%;--_max:${(max / scale) * 100}%"><span class="ui-linear-meter__label">${name}</span><span class="ui-linear-meter__track" aria-hidden="true"><i class="ui-linear-meter__fill"></i><i class="ui-linear-meter__limit"></i></span><b class="ui-linear-meter__value ui-tabular">${groupNumber(v)}${unit}</b><small class="ui-linear-meter__note">${meterNote(m.bound, over, bound)}</small></div>`;
};
const meterRows: [string, number, number, string, number][] = [
  ['건폐율', 54, 60, '%', 100],
  ['용적률', 212, 250, '%', 300],
  ['높이', 31, 28, 'm', 40],
];
/* the rows are not pressed here; a row the caller makes a link is an <a class="ui-meter-list__link"> around its
   meter, inside the <li>, which also takes the row's data-* (the React component) */
const meterList = (p: Props, rows = meterRows) =>
  `<ul ${attrs('meter-list', { density: 'regular', ...p })}>${rows
    .map(
      ([name, v, max, unit, scale]) =>
        `<li>${linearMeter({ layout: 'inline', bound: 'limit', state: v > max ? 'over' : 'under' }, { name, v, max, unit, scale })}</li>`,
    )
    .join('')}</ul>`;

const tabs = ['평면', '단면', '입면'];
const active = (p: Props, at = 0) =>
  `<div ${attrs('active-indicator', p)} role="tablist" aria-label="도면 종류" data-ui="active-indicator">${tabs.map((t, i) => `<button type="button" role="tab" aria-selected="${i === at}" tabindex="${i === at ? 0 : -1}">${t}</button>`).join('')}<span class="ui-active-indicator__bar" aria-hidden="true"></span></div>`;

const sortGlyph: Record<string, string> = {
  ascending: 'arrow-up',
  descending: 'arrow-down',
  none: 'chevrons-up-down',
};
const sort = (p: Props) =>
  `<span ${attrs('sort-indicator', p)} aria-hidden="true">${icon(sortGlyph[p.direction]!)}</span>`;

const required = (p: Props, label = '이름') =>
  `<span class="ui-label">${label}${p.type === 'word' ? '<span class="ui-required-mark" data-type="word">필수</span>' : '<abbr class="ui-required-mark" data-type="asterisk" title="꼭 넣어야 함">*</abbr>'}</span>`;

/* the sample of one value: --_v is the value (a CSS value or a var(--role)); the mark draws it by its group */
const swatchSample: Record<string, string> = {
  color: 'var(--color-ink-2)',
  type: 'var(--type-title)',
  space: 'var(--space-5)',
  radius: 'var(--radius-m)',
  line: 'var(--line-strong)',
};
const swatch = (p: Props, value = swatchSample[p.kind]) =>
  `<span ${attrs('value-swatch', p)} style="--_v:${value}" aria-hidden="true"><span class="ui-value-swatch__mark">${p.kind === 'type' ? '가Aa' : ''}</span></span>`;

const rows: [string, string, number][] = [
  ['배치도', '12.03', 3],
  ['단면도', '12.09', 1],
  ['평면도', '12.07', 2],
];

export const indicators: Topic = {
  id: 'indicators',
  ko: '상태 표시',
  en: 'Indicators',
  group: 'parts',
  note: '지금 어디인지, 어떤 상태인지 알리는 작은 표시',
  items: [
    {
      id: 'page-dots',
      ko: '페이지 점',
      en: 'Page dots',
      also: ['페이지 인디케이터', '도트 인디케이터', '캐러셀 점'],
      keywords: [
        '그림 밑 작은 점들',
        '몇 번째 장인지 점으로',
        '넘기면 점이 바뀜',
        '길쭉한 점 하나',
      ],
      use: '넘기는 장이 몇 개이고 지금 어디인지 보일 때.',
      diff: { carousel: '넘기는 판이 아니라 그 밑 점', pagination: '번호 없이 점만' },
      props: { style: ['bar', 'dot'] },
      labels: { bar: '길쭉하게', dot: '점만' },
      parts: { 점: 'dot', '지금 점': 'current-dot' },
      tokens: [
        'color/ink',
        'color/ink-2',
        'color/line-control',
        'space/2',
        'radius/pill',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => dots(p),
      stage: () =>
        `<div class="demo-ind-slides" data-ui="ind-slides"><div class="demo-ind-slides__view"><div class="demo-ind-slides__track">${['site', 'plan', 'section', 'plan'].map((g, i) => `<figure>${UI.pic(g)}<figcaption class="ui-mono">${i + 1} / 4</figcaption></figure>`).join('')}</div></div>${dots({ style: 'bar' })}</div>`,
    },
    {
      id: 'status-dot',
      ko: '상태 점',
      en: 'Status dot',
      also: ['상태 표시등', '불빛', '인디케이터 점'],
      keywords: ['이름 옆 작은 초록 점', '켜짐 꺼짐 불빛', '연결 상태 점과 글자'],
      use: '하나하나의 상태를 점과 낱말로 붙일 때.',
      diff: {
        badge: '수가 아니라 상태',
        'live-indicator': '지금 움직이지 않아도 붙는다',
        tag: '점과 낱말만, 테 없이',
        'status-tag': '작업 항목이 아니라 기기나 연결의 상태',
      },
      props: { tone: ['ok', 'warn', 'danger', 'neutral'] },
      labels: { ok: '맞음', warn: '주의', danger: '오류', neutral: '꺼짐' },
      parts: { 점: 'dot', 낱말: 'label' },
      slots: { children: 'label' },
      tokens: [
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/ok',
        'color/warn',
        'color/danger',
        'type/label',
        'radius/pill',
      ],
      render: (p) => statusDot(p),
      stage: () =>
        `<ul class="demo-ind-files" data-ui="ind-reconnect">${[
          ['배치도.dwg', 'ok'],
          ['평면도.3dm', 'danger'],
          ['단면도.dwg', 'neutral'],
        ]
          .map(
            ([f, t]) =>
              `<li><span class="ui-mono">${f}</span>${statusDot({ tone: t })}${t === 'danger' ? btn({ size: 's', label: '다시 연결' }) : ''}</li>`,
          )
          .join('')}</ul>`,
    },
    {
      id: 'typing-indicator',
      ko: '입력 중 표시',
      en: 'Typing indicator',
      also: ['타이핑 인디케이터', '점 세 개 말풍선', '작성 중'],
      keywords: ['말풍선 안 점 세 개', '상대가 글 쓰는 중', '통통 튀는 점'],
      use: '상대가 지금 답을 쓰고 있음을 알릴 때.',
      diff: { 'thinking-indicator': '사람이 치는 중', spinner: '대화 자리에 말풍선으로' },
      props: { motion: ['bounce', 'none'] },
      labels: { bounce: '튐', none: '멈춤' },
      tokens: ['color/ink-3', 'space/1', 'radius/pill', 'motion/ease'],
      render: (p) => typing(p),
      stage: () =>
        `<div class="demo-ind-chat" data-ui="ind-typing" data-demo-motion><p class="demo-ind-bubble" data-side="me">단면 수정본 있나요?</p><p class="demo-ind-bubble" data-side="them" data-typing>${typing({ motion: 'bounce' })}</p>${btn({ size: 's', variant: 'ghost', icon: 'start', glyph: 'rotate-ccw', label: '다시' })}</div>`,
    },
    {
      id: 'live-indicator',
      ko: '라이브 표시',
      en: 'Live indicator',
      also: ['실시간 표시', '온에어', '녹화 중'],
      keywords: ['깜박이는 점과 실시간', '지금 돌아가는 중', '움직이는 빨간 점 대신 주황 점'],
      use: '지금 이 순간 돌아가고 있음을 알릴 때.',
      diff: { 'status-dot': '지금 움직이는 것에만', badge: '수가 아니라 지금임' },
      props: { state: ['live', 'paused'] },
      labels: { live: '실시간', paused: '멈춤' },
      parts: { 점: 'dot', 낱말: 'label' },
      tokens: ['color/ink', 'color/ink-3', 'color/accent', 'type/label', 'radius/pill'],
      render: (p) => live(p),
      stage: () =>
        `<div class="demo-screen demo-ind-live" data-ui="ind-live"><header>${live({ state: 'live' })}<span class="demo-ind-live__who">2명 보는 중</span>${btn({ size: 's', icon: 'only', glyph: 'pause', label: '멈추기' })}</header><div class="demo-ind-live__view">${UI.pic('site')}</div></div>`,
    },
    {
      id: 'gauge',
      ko: '게이지',
      en: 'Gauge',
      also: ['미터', '계기판', '반원 그래프'],
      keywords: ['반원 계기판', '바늘 대신 차오르는 호', '한도 눈금이 있는 반원'],
      use: '한 값이 한도에 얼마나 가까운지 볼 때.',
      diff: { 'progress-bar': '일의 진행이 아니라 값', 'completion-meter': '한도에 대한 값' },
      props: { state: ['within', 'over'] },
      labels: { within: '한도 안', over: '넘음' },
      parts: { 호: 'track', 값: 'value', '한도 눈금': 'limit', 읽기: 'readout' },
      /* slots: none; the value, the limit and the name are data props */
      slots: {},
      tokens: [
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/cta',
        'color/danger',
        'type/display',
        'type/small',
        'space/1',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => gauge(p, p.state === 'over' ? 64 : 54),
      stage: () =>
        `<div class="demo-ind-gauge" data-ui="ind-gauge">${gauge({ state: 'within' })}<div class="demo-ind-gauge__ctl"><span class="ui-label">건물 폭</span>${btn({ size: 's', icon: 'only', glyph: 'minus', label: '줄이기' }).replace('<button', '<button data-d="-4"')}${btn({ size: 's', icon: 'only', glyph: 'plus', label: '늘리기' }).replace('<button', '<button data-d="4"')}</div></div>`,
    },
    {
      id: 'linear-meter',
      ko: '가로 막대 측정기',
      en: 'Linear meter',
      also: ['막대 게이지', '미터', '한도 막대'],
      keywords: [
        '한도 눈금이 있는 가로 막대',
        '얼마나 찼나 막대와 숫자',
        '넘으면 빨개지는 막대',
        '목표 눈금까지 차는 막대',
      ],
      use: '한 값을 한도나 목표에 견줘 막대로 보일 때.',
      diff: {
        gauge: '호가 아니라 곧은 막대, 줄에 들어간다',
        'progress-bar': '일의 진행이 아니라 값과 한도',
      },
      props: {
        layout: ['stacked', 'inline'],
        bound: ['limit', 'target'],
        state: ['under', 'over'],
      },
      labels: {
        stacked: '위아래',
        inline: '한 줄',
        bound: '기준',
        limit: '한도',
        target: '목표',
        under: '기준 아래',
        over: '기준 넘음',
      },
      parts: { 이름: 'label', 길: 'track', 채움: 'fill', 눈금: 'limit', 값: 'value', 기준: 'note' },
      slots: { children: 'label', props: ['note'] },
      tokens: [
        'color/surface',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/cta',
        'color/ok',
        'color/danger',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
        'radius/pill',
        'line/hair',
        'line/strong',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) =>
        linearMeter(
          p,
          p.bound === 'target'
            ? {
                name: '이번 달 도면',
                v: p.state === 'over' ? 42 : 31,
                max: 40,
                unit: '장',
                scale: 50,
              }
            : { name: '건폐율', v: p.state === 'over' ? 64 : 54, max: 60 },
        ),
      stage: () =>
        `<div class="demo-ind-meters">${linearMeter({ bound: 'limit', state: 'over' }, { v: 64 })}${linearMeter({ bound: 'target', state: 'over' }, { name: '이번 달 도면', v: 42, max: 40, unit: '장', scale: 50 })}</div>`,
    },
    {
      id: 'meter-list',
      ko: '측정기 목록',
      en: 'Meter list',
      also: ['막대 목록', '한도 목록'],
      keywords: ['줄 맞춘 가로 막대 여러 개', '이름 막대 숫자가 세로로 맞음', '여러 한도를 한눈에'],
      use: '여러 값을 같은 줄 맞춤으로 견줄 때.',
      diff: {
        'linear-meter': '여러 개를 이름, 막대, 값 칸을 맞춰 놓는다',
        table: '숫자 대신 막대로 견준다',
      },
      props: { density: ['regular', 'compact'] },
      labels: { regular: '보통', compact: '촘촘히' },
      parts: { 줄: 'row', '가로 막대 측정기': 'linear-meter', 링크: 'link' },
      /* slots: none; the rows come from a data prop, each a linear meter's name and values, and its link and data-* */
      slots: {},
      tokens: [
        'color/hover',
        'color/press',
        'color/ink-2',
        'color/line',
        'space/1',
        'space/2',
        'space/3',
        'size/control-s',
        'size/row',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => meterList(p),
      /* the cell shows a piece: one row within its limit and the one over it */
      stage: (p) => meterList(p, [meterRows[0]!, meterRows[2]!]),
    },
    {
      id: 'scroll-progress',
      ko: '스크롤 진행 표시',
      en: 'Scroll progress',
      also: ['읽기 진행 막대', '리딩 프로그레스'],
      keywords: ['맨 위 얇은 막대가 차오름', '글을 얼마나 읽었나', '내리면 늘어나는 줄'],
      use: '긴 글에서 얼마나 읽었는지 보일 때.',
      diff: { 'progress-bar': '일이 아니라 읽은 만큼', 'top-loading-bar': '내린 만큼 찬다' },
      props: { at: ['30', '0', '100'] },
      labels: { at: '내린 곳' },
      parts: { 막대: 'bar' },
      tokens: ['color/line', 'color/cta', 'motion/fast'],
      wide: true,
      render: (p) =>
        `<div ${attrs('scroll-progress', p)} role="progressbar" aria-label="읽은 정도" aria-valuenow="${p.at}" style="--_at:${p.at}%"></div>`,
      stage: () =>
        `<div class="demo-screen demo-ind-read" data-ui="ind-read"><div class="ui-scroll-progress" role="progressbar" aria-label="읽은 정도" aria-valuenow="0" style="--_at:0%"></div><div class="demo-ind-read__text" tabindex="0"><b>설계 설명서</b><p>대지는 남쪽으로 완만하게 내려가는 땅이다. 진입은 북쪽 길에서 한다.</p><p>건물은 두 동으로 나누어 가운데 마당을 둔다. 마당은 아래층 식당과 이어진다.</p><p>단면은 층마다 0.6m씩 물러나 테라스를 만든다. 외벽은 벽돌로 마감한다.</p><p>지붕은 평지붕으로 하고 태양광 판을 얹는다. 빗물은 마당의 연못으로 모은다.</p></div></div>`,
    },
    {
      id: 'active-indicator',
      ko: '현재 위치 표시',
      en: 'Active indicator',
      also: ['액티브 인디케이터', '탭 밑줄', '움직이는 밑줄'],
      keywords: ['고른 탭 밑 굵은 선', '옆으로 미끄러지는 밑줄', '지금 고른 곳 표시'],
      use: '여럿 가운데 지금 고른 곳을 선으로 짚을 때.',
      diff: { 'top-tabs': '탭 아래 움직이는 선만', 'segmented-control': '바탕이 아니라 밑줄' },
      props: { at: ['1', '2', '3'] },
      labels: { at: '고른 탭' },
      parts: { 탭: 'tab', 밑줄: 'bar' },
      tokens: [
        'color/ink',
        'color/ink-3',
        'color/line',
        'space/1',
        'space/4',
        'size/control',
        'radius/s',
        'line/hair',
        'line/strong',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => active(p, +p.at - 1),
      stage: () =>
        `<div class="demo-screen demo-ind-tabs">${active({})}<div class="demo-ind-tabs__body">${UI.pic('plan')}</div></div>`,
    },
    {
      id: 'sort-indicator',
      ko: '정렬 표시',
      en: 'Sort indicator',
      also: ['정렬 화살표', '소트 아이콘'],
      keywords: ['머리줄 옆 위아래 화살표', '누르면 오름 내림 바뀜', '정렬 기준 표시'],
      use: '목록이 무엇으로 어느 쪽 정렬됐는지 보일 때.',
      diff: { table: '표가 아니라 그 머리의 화살표', 'sliders-icon': '거르기가 아니라 순서' },
      props: { direction: ['ascending', 'descending', 'none'] },
      labels: { ascending: '오름', descending: '내림', none: '안 함' },
      slots: {},
      tokens: ['color/ink', 'color/ink-3'],
      render: (p) => `<span class="demo-ind-sorthead">날짜${sort(p)}</span>`,
      stage: () =>
        `<div class="demo-ind-sort" data-ui="ind-sort"><div class="demo-ind-sort__head">${[
          ['name', '이름'],
          ['date', '날짜'],
          ['n', '판'],
        ]
          .map(
            ([k, t], i) =>
              `<button type="button" data-key="${k}" aria-sort="${i === 1 ? 'descending' : 'none'}">${t}${sort({ direction: i === 1 ? 'descending' : 'none' })}</button>`,
          )
          .join('')}</div><ul>${rows
          .slice()
          .sort((a, b) => b[1].localeCompare(a[1]))
          .map(
            (r) =>
              `<li><span>${r[0]}</span><span class="ui-mono">${r[1]}</span><span class="ui-mono">${r[2]}</span></li>`,
          )
          .join('')}</ul></div>`,
    },
    {
      id: 'required-mark',
      ko: '필수 표시',
      en: 'Required mark',
      also: ['별표', '필수 입력 표시', '애스터리스크'],
      keywords: ['라벨 옆 별표', '꼭 넣어야 하는 칸', '필수라고 적힌 작은 글'],
      use: '꼭 채워야 하는 칸을 미리 알릴 때.',
      diff: { 'inline-error': '틀리기 전에 미리 알린다' },
      props: { type: ['asterisk', 'word'] },
      labels: { asterisk: '별표', word: '낱말' },
      slots: {},
      tokens: ['color/ink', 'color/ink-3', 'type/small'],
      render: (p) => required(p),
      stage: () =>
        `<form class="demo-ind-form" data-ui="ind-required" novalidate><label class="ui-text-field">${required({ type: 'asterisk' }, '도면 이름')}<input class="ui-input" type="text" required placeholder="예: 1층 평면도" autocomplete="off"><span class="ui-help" hidden></span></label>${btn({ variant: 'primary', size: 's', label: '올리기' }).replace('type="button"', 'type="submit"')}</form>`,
    },
    {
      id: 'value-swatch',
      ko: '값 견본',
      en: 'Value swatch',
      also: ['색 견본', '토큰 견본', '스와치'],
      keywords: ['색 칩', '글자 크기 견본', '간격 막대', '둥근 모서리 견본', '선 굵기 견본'],
      use: '값 하나를 그 무리에 맞는 모양으로 보일 때. 이름과 값 옆에 둔다.',
      diff: {
        'status-dot': '상태가 아니라 값의 생김새',
        badge: '수가 아니라 값 하나의 모양',
      },
      props: { kind: ['color', 'type', 'space', 'radius', 'line'], size: ['m', 's'] },
      labels: {
        kind: '무리',
        color: '색',
        type: '글자',
        space: '간격',
        radius: '둥글기',
        line: '선',
      },
      parts: { 견본: 'mark' },
      slots: {},
      tokens: [
        'color/recessed',
        'color/ink',
        'color/ink-3',
        'color/line-control',
        'space/1',
        'space/2',
        'radius/s',
        'line/hair',
      ],
      render: (p) => swatch(p),
      stage: () =>
        `<dl class="demo-ind-swatches">${(
          [
            ['color', '색'],
            ['type', '글자'],
            ['space', '간격'],
            ['radius', '둥글기'],
            ['line', '선'],
          ] as [string, string][]
        )
          .map(([k, t]) => `<div><dt>${t}</dt><dd>${swatch({ kind: k, size: 'm' })}</dd></div>`)
          .join('')}</dl>`,
    },
  ],
};

/* ind-slides (sample): dots and the slides move together; the slides also follow a drag */
UI.part('ind-slides', (el) => {
  const track = $('.demo-ind-slides__track', el),
    tabsEl = $$('[role=tab]', el),
    n = tabsEl.length;
  let at = 0;
  const go = (i: number) => {
    at = (i + n) % n;
    track.style.transform = `translateX(${-at * 100}%)`;
    tabsEl.forEach((t, j) => {
      t.setAttribute('aria-selected', String(j === at));
      t.tabIndex = j === at ? 0 : -1;
    });
  };
  tabsEl.forEach((t, i) => on(t, 'click', () => go(i)));
  on(el, 'keydown', (e) => {
    const k = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (k && e.target.closest('[role=tab]')) {
      e.preventDefault();
      go(at + k);
      tabsEl[at]!.focus();
    }
  });
  const view = $('.demo-ind-slides__view', el);
  let x0: number | null = null;
  on(view, 'pointerdown', (e) => {
    x0 = e.clientX;
    view.setPointerCapture(e.pointerId);
  });
  on(view, 'pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 20) go(at + (dx < 0 ? 1 : -1));
    else go(at + 1);
  });
  go(0);
});

/* ind-reconnect (sample): the broken file connects again: 연결 중, then 동기화됨 */
UI.part('ind-reconnect', (el) => {
  on(el, 'click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const dot = b.parentElement.querySelector('.ui-status-dot');
    const set = (t: string) => {
      dot.dataset.tone = t;
      dot.lastChild!.textContent = statusWords[t];
    };
    b.disabled = true;
    set('warn');
    setTimeout(() => {
      set('ok');
      b.hidden = true;
    }, 1200);
  });
});

/* ind-typing (sample): the dots bounce three times, then the answer comes; "다시" plays it again */
UI.part('ind-typing', (el) => {
  const slot = $('[data-typing]', el);
  const play = () => {
    slot.innerHTML = typing({ motion: 'bounce' });
    slot.removeAttribute('data-done');
    setTimeout(() => {
      slot.dataset.done = '';
      slot.textContent = '네, 방금 올렸어요.';
    }, 2400);
  };
  on($('.ui-button', el), 'click', play);
  setTimeout(() => {
    if (!el.isConnected) return;
    slot.dataset.done = '';
    slot.textContent = '네, 방금 올렸어요.';
  }, 2400);
});

/* ind-live (sample): pause and resume the live view */
UI.part('ind-live', (el) => {
  const b = $('.ui-button', el),
    mark = $('.ui-live-indicator', el),
    who = $('.demo-ind-live__who', el);
  on(b, 'click', () => {
    const paused = mark.dataset.state !== 'paused';
    mark.dataset.state = paused ? 'paused' : 'live';
    mark.lastChild!.textContent = paused ? '멈춤' : '실시간';
    who.textContent = paused ? '12:04에 멈춤' : '2명 보는 중';
    b.innerHTML = icon(paused ? 'play' : 'pause');
    b.setAttribute('aria-label', paused ? '다시 보기' : '멈추기');
  });
});

/* ind-gauge (sample): the width moves the value; over the limit the gauge says so in words */
UI.part('ind-gauge', (el) => {
  const g = $('.ui-gauge', el);
  on(el, 'click', (e) => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    const max = +g.style.getPropertyValue('--_max');
    const v = Math.max(30, Math.min(80, +g.getAttribute('aria-valuenow')! + +b.dataset.d));
    g.setAttribute('aria-valuenow', v as any);
    g.style.setProperty('--_at', v as any);
    g.toggleAttribute('data-over', v > max);
    $('[data-v]', g).textContent = v + '%';
    $('small', g).innerHTML =
      v > max ? `${icon('x-circle', 's')}한도 ${max}% 초과` : `한도 ${max}%`;
  });
});

/* ind-read (sample): the bar follows how far the text is scrolled */
UI.part('ind-read', (el) => {
  const text = $('.demo-ind-read__text', el),
    bar = $('.ui-scroll-progress', el);
  on(text, 'scroll', () => {
    const v = Math.round(
      (text.scrollTop / Math.max(1, text.scrollHeight - text.clientHeight)) * 100,
    );
    bar.style.setProperty('--_at', v + '%');
    bar.setAttribute('aria-valuenow', v as any);
  });
});

/* active-indicator: the bar slides under the picked tab */
UI.part('active-indicator', (el) => {
  const list = $$('[role=tab]', el),
    bar = $('.ui-active-indicator__bar', el);
  const put = (t: El) => {
    bar.style.setProperty('--_x', t.offsetLeft + 'px');
    bar.style.setProperty('--_w', t.offsetWidth + 'px');
  };
  const pick = (t: El, focus?: boolean) => {
    list.forEach((x) => {
      x.setAttribute('aria-selected', String(x === t));
      x.tabIndex = x === t ? 0 : -1;
    });
    put(t);
    if (focus) t.focus();
  };
  list.forEach((t) => on(t, 'click', () => pick(t)));
  on(el, 'keydown', (e) => {
    const i = list.indexOf(document.activeElement as El),
      k = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (i < 0 || !k) return;
    e.preventDefault();
    pick(list[(i + k + list.length) % list.length]!, true);
  });
  requestAnimationFrame(() => {
    el.dataset.ready = '';
    put($('[aria-selected="true"]', el) || list[0]);
  });
});

/* ind-sort (sample): a header press sorts by it; a second press turns the order round */
UI.part('ind-sort', (el) => {
  const ul = $('ul', el),
    heads = $$('[data-key]', el);
  on(el, 'click', (e) => {
    const h = e.target.closest('[data-key]');
    if (!h) return;
    const dir = h.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
    heads.forEach((x) => {
      const d = x === h ? dir : 'none';
      x.setAttribute('aria-sort', d);
      $('.ui-sort-indicator', x).outerHTML = sort({ direction: d });
    });
    const i = ({ name: 0, date: 1, n: 2 } as Record<string, number>)[h.dataset.key]!;
    const items = $$('li', ul).sort((a, b) => {
      const x: any = a.children[i]!.textContent,
        y: any = b.children[i]!.textContent;
      const c = i === 2 ? x - y : x.localeCompare(y, 'ko');
      return dir === 'ascending' ? c : -c;
    });
    ul.append(...items);
  });
});

/* ind-required (sample): sending with the marked field empty says what is missing */
UI.part('ind-required', (el) => {
  const input = $('input', el),
    help = $('.ui-help', el);
  on(el, 'submit', (e) => {
    e.preventDefault();
    if (!input.value.trim()) {
      input.setAttribute('aria-invalid', 'true');
      help.hidden = false;
      help.dataset.tone = 'error';
      help.innerHTML = icon('alert', 's') + '도면 이름을 넣어 주세요';
      input.focus();
    } else {
      input.removeAttribute('aria-invalid');
      help.hidden = true;
      UI.toast('올렸습니다', { type: 'success' });
    }
  });
  on(input, 'input', () => {
    if (input.value.trim()) {
      input.removeAttribute('aria-invalid');
      help.hidden = true;
    }
  });
});
