/* Topic: 날짜와 시간 (Date and time). Registry and behaviour; the look is in date.css.
   The month grid is one component, inline-calendar (part "calendar"); the date picker and the range
   picker put the same grid in a floating panel. Floating panels here use the popover attribute, so
   they sit in the top layer and are never cut by the frame around the cells; the part
   "date-pop" places them under their button. The samples use a fixed "today" (10 December 2026)
   so that the screen does not change from day to day; a project passes its own. */
import { UI, type Topic, type El, type Props } from '../ui';
import {
  addDays,
  addMonths,
  dayKey,
  dayWords,
  iso,
  longDay as long,
  monthDays,
  monthTitle,
  NAMES_SHOWN,
  pad,
  parseDay as parse,
  WEEKDAYS as WD,
  type DayEntry,
} from '../days';

const { icon, attrs, $, $$, on } = UI;

const TODAY = '2026-12-10';
const short = (s: string) => {
  const d = parse(s);
  return `${d.getMonth() + 1}.${pad(d.getDate())}`;
};
const dayCount = (a: string, b: string) =>
  Math.round(((parse(b) as any) - (parse(a) as any)) / 864e5) + 1;
const events: Record<string, string> = {
  '2026-12-03': '구조 검토',
  '2026-12-14': '설계 회의',
  '2026-12-18': '도면 제출',
  '2026-12-22': '현장 답사',
  '2027-01-07': '모형 반입',
};

/* ---------- the month grid (inline-calendar) ---------- */

/* o: { month: 'YYYY-MM', value, from, to, dots } -> the inside of .ui-inline-calendar */
const gridHTML = (o: Props) => {
  const first = parse(o.month + '-01'),
    y = first.getFullYear(),
    m = first.getMonth();
  const start = new Date(y, m, 1 - first.getDay());
  const weeks = Math.ceil((first.getDay() + new Date(y, m + 1, 0).getDate()) / 7);
  let days = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const s = iso(d),
      out = d.getMonth() !== m;
    const inRange = o.from && o.to && s >= o.from && s <= o.to;
    const edge = o.from && s === o.from ? 'start' : o.to && s === o.to ? 'end' : '';
    days += `<button type="button" class="ui-inline-calendar__day" data-date="${s}"${out ? ' data-outside' : ''}${s === TODAY ? ' data-today aria-current="date"' : ''}${inRange ? ' data-in' : ''}${edge ? ` data-edge="${edge}"` : ''}${o.dots && events[s] ? ` data-dot title="${events[s]}"` : ''} aria-pressed="${s === o.value || !!edge}" aria-label="${long(s)}${events[s] && o.dots ? ', ' + events[s] : ''}"><span>${d.getDate()}</span></button>`;
  }
  return `<div class="ui-inline-calendar__head"><button type="button" class="ui-inline-calendar__step" data-step="-1" aria-label="이전 달">${icon('chevron-left')}</button><b class="ui-inline-calendar__title">${y}년 ${m + 1}월</b><button type="button" class="ui-inline-calendar__step" data-step="1" aria-label="다음 달">${icon('chevron-right')}</button></div>
      <div class="ui-inline-calendar__grid" role="group" aria-label="${y}년 ${m + 1}월">${WD.map((w) => `<span class="ui-inline-calendar__wd" aria-hidden="true">${w}</span>`).join('')}${days}</div>`;
};
const calendar = (o: Props, more = '') =>
  `<div class="ui-inline-calendar" data-ui="calendar" data-month="${o.month}"${o.value ? ` data-value="${o.value}"` : ''}${o.mode ? ` data-mode="${o.mode}"` : ''}${o.from ? ` data-from="${o.from}"` : ''}${o.to ? ` data-to="${o.to}"` : ''}${o.dots ? ' data-dots' : ''}${more}>${gridHTML(o)}</div>`;

/* ---------- the other parts ---------- */

/* ---------- the month of a schedule (month-view) ---------- */

const work: Record<string, DayEntry> = {
  '2026-12-03': { names: ['구조 검토'] },
  '2026-12-07': { late: 2 },
  '2026-12-09': { late: 1 },
  '2026-12-10': { due: 1 },
  '2026-12-14': { names: ['설계 회의'], due: 3 },
  '2026-12-16': { due: 2 },
  '2026-12-18': { names: ['중간 도면 제출과 설명서 묶기', '모형 사진 찍기', '패널 출력'], due: 4 },
  '2026-12-22': { names: ['현장 답사'] },
  '2026-12-29': { due: 1 },
  '2027-01-07': { names: ['모형 반입'] },
};
const countMark = (kind: 'late' | 'due', n?: number) =>
  n
    ? `<span class="ui-month-view__count" data-kind="${kind}">${icon(kind === 'late' ? 'alert' : 'clock')}<span class="ui-month-view__word">${kind === 'late' ? '지연' : '마감'}</span>${n}</span>`
    : '';
const viewDay = (s: string, month: string, value: string | undefined, stop: string | undefined) => {
  const e = work[s] ?? {},
    names = e.names ?? [],
    more = names.length - NAMES_SHOWN;
  return `<button type="button" class="ui-month-view__day" data-date="${s}"${s.slice(0, 7) !== month ? ' data-outside' : ''}${s === TODAY ? ' data-today aria-current="date"' : ''} aria-pressed="${s === value}" tabindex="${s === stop ? 0 : -1}" aria-label="${dayWords(s, e, { today: TODAY })}"><span class="ui-month-view__date">${parse(s).getDate()}</span>${
    names.length
      ? `<span class="ui-month-view__names">${names
          .slice(0, NAMES_SHOWN)
          .map((n) => `<span class="ui-month-view__name">${n}</span>`)
          .join('')}</span>`
      : ''
  }${e.late || e.due || more > 0 ? `<span class="ui-month-view__counts">${more > 0 ? `<span class="ui-month-view__more">+${more}</span>` : ''}${countMark('late', e.late)}${countMark('due', e.due)}</span>` : ''}</button>`;
};
const viewInner = (month: string, value?: string) => {
  const days = monthDays(month);
  /* the one day in the tab order: the chosen one, else today, else the first of the month, whichever is shown */
  const stop = [value, TODAY, `${month}-01`].find((s) => s && days.includes(s));
  const step = (n: number, glyph: string, label: string) =>
    UI.button({ size: 's', icon: 'only', glyph, label, more: `data-step="${n}"` });
  return `<div class="ui-month-view__head"><h2 class="ui-month-view__title" aria-live="polite">${monthTitle(month)}</h2><div class="ui-month-view__steps">${UI.button({ size: 's', label: '오늘', more: 'data-now' })}${step(-1, 'chevron-left', '이전 달')}${step(1, 'chevron-right', '다음 달')}</div></div><div class="ui-month-view__weekdays" aria-hidden="true">${WD.map((w) => `<span>${w}</span>`).join('')}</div><div class="ui-month-view__grid" role="group" aria-label="${monthTitle(month)}">${days.map((s) => viewDay(s, month, value, stop)).join('')}</div>`;
};
const monthView = (p: Props, month = '2026-12', value = '2026-12-14') =>
  `<div ${attrs('month-view', p)} data-ui="month-view" data-month="${month}" data-value="${value}">${viewInner(month, value)}</div>`;

const dateField = (p: Props, value = '2026-12-14') => {
  const d = parse(value),
    err = p.state === 'error';
  const [y, m, dd] = err
    ? ['2026', '02', '30']
    : [String(d.getFullYear()), pad(d.getMonth() + 1), pad(d.getDate())];
  const id = UI.uid('df');
  return `<div ${attrs('date-field', p)} data-ui="date-field" role="group" aria-labelledby="${id}"><span class="ui-label" id="${id}">제출일</span><div class="ui-input ui-date-field__box"${err ? ' aria-invalid="true"' : ''}><input data-seg="y" inputmode="numeric" maxlength="4" value="${y}" aria-label="년"${err ? ' aria-invalid="true"' : ''}${p.state === 'disabled' ? ' disabled' : ''}><i>.</i><input data-seg="m" inputmode="numeric" maxlength="2" value="${m}" aria-label="월"${err ? ' aria-invalid="true"' : ''}${p.state === 'disabled' ? ' disabled' : ''}><i>.</i><input data-seg="d" inputmode="numeric" maxlength="2" value="${dd}" aria-label="일"${err ? ' aria-invalid="true"' : ''}${p.state === 'disabled' ? ' disabled' : ''}><span class="ui-date-field__wd">${err ? '' : `(${WD[d.getDay()]})`}</span></div><span class="ui-help" aria-live="polite"${err ? ' data-tone="error"' : ''}>${err ? icon('alert', 's') + '2월에는 30일이 없습니다' : '↑ ↓ 키로 하나씩 바꿉니다'}</span></div>`;
};

const pickerField = (value: string, open: boolean) => {
  const id = UI.uid('dp');
  return `<div class="ui-date-picker" data-ui="date-picker"><span class="ui-label">제출일</span><button type="button" class="ui-input ui-date-picker__button" aria-haspopup="dialog" aria-expanded="${open}"${open ? '' : ` popovertarget="${id}"`}><span class="ui-date-picker__value">${long(value)}</span>${icon('calendar')}</button>${
    open
      ? `<div class="ui-float ui-date-picker__pop" data-static>${calendar({ month: value.slice(0, 7), value })}</div>`
      : `<div class="ui-float ui-date-picker__pop" id="${id}" popover role="dialog" aria-label="날짜 고르기">${calendar({ month: value.slice(0, 7), value })}</div>`
  }</div>`;
};

const rangeField = (from: string, to: string, open: boolean) => {
  const id = UI.uid('dr');
  const cal = calendar({ month: from.slice(0, 7), from, to, mode: 'range' });
  return `<div ${attrs('date-range-picker', { expanded: String(open) })} data-ui="date-range-picker"><span class="ui-label">전시 기간</span><button type="button" class="ui-input ui-date-picker__button" aria-haspopup="dialog" aria-expanded="${open}"${open ? '' : ` popovertarget="${id}"`}><span class="ui-date-range-picker__value"><b>${short(from)}</b><i>–</i><b>${short(to)}</b><em>${dayCount(from, to)}일</em></span>${icon('calendar')}</button>${
    open
      ? `<div class="ui-float ui-date-picker__pop" data-static>${cal}<p class="ui-date-range-picker__note">${short(from)} – ${short(to)} · ${dayCount(from, to)}일</p></div>`
      : `<div class="ui-float ui-date-picker__pop" id="${id}" popover role="dialog" aria-label="기간 고르기">${cal}<p class="ui-date-range-picker__note">시작일을 고른 뒤 끝날을 고르세요</p></div>`
  }</div>`;
};

const monthPicker = (p: Props, value = '2026-12') => {
  const y = +value.slice(0, 4);
  return `<div ${attrs('month-picker', p)} data-ui="month-picker" data-year="${y}" data-value="${value}"><div class="ui-month-picker__head"><button type="button" class="ui-inline-calendar__step" data-step="-1" aria-label="이전 해">${icon('chevron-left')}</button><b class="ui-tabular">${y}</b><button type="button" class="ui-inline-calendar__step" data-step="1" aria-label="다음 해">${icon('chevron-right')}</button></div><div class="ui-month-picker__grid">${Array.from(
    { length: 12 },
    (_, i) => {
      const v = `${y}-${pad(i + 1)}`;
      return `<button type="button" data-month="${v}" aria-pressed="${v === value}"${v === TODAY.slice(0, 7) ? ' data-now' : ''}>${i + 1}월</button>`;
    },
  ).join('')}</div></div>`;
};

const times = Array.from(
  { length: 19 },
  (_, i) => `${pad(9 + Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`,
);
const timePicker = (p: Props, value = '14:30') => {
  const id = UI.uid('tp'),
    open = p.expanded === 'true';
  const list = times
    .map(
      (t) =>
        `<li class="ui-opt" role="option" tabindex="-1" aria-selected="${t === value}" data-time="${t}"><span class="ui-tabular">${t}</span></li>`,
    )
    .join('');
  return `<div ${attrs('time-picker', p)} data-ui="time-picker"><span class="ui-label">회의 시각</span><button type="button" class="ui-input ui-time-picker__button" aria-haspopup="listbox" aria-expanded="${open}"${open ? '' : ` popovertarget="${id}"`}${p.state === 'disabled' ? ' disabled' : ''}><span class="ui-time-picker__value ui-tabular">${value}</span>${icon('clock')}</button>${
    open
      ? `<ul class="ui-float ui-time-picker__pop" data-static role="listbox" aria-label="시각">${list}</ul>`
      : `<ul class="ui-float ui-date-picker__pop ui-time-picker__pop" id="${id}" popover role="listbox" aria-label="시각">${list}</ul>`
  }</div>`;
};

const wheelCols: Record<string, string[]> = {
  half: ['오전', '오후'],
  hour: Array.from({ length: 12 }, (_, i) => String(i + 1)),
  minute: ['00', '10', '20', '30', '40', '50'],
};
const wheel = (p: Props, v: Record<string, string> = { half: '오후', hour: '2', minute: '30' }) =>
  `<div ${attrs('wheel-picker', p)} data-ui="wheel-picker">${Object.entries(wheelCols)
    .map(
      ([k, list]) =>
        `<div class="ui-wheel-picker__col" data-col="${k}" role="listbox" tabindex="0" aria-label="${({ half: '오전 오후', hour: '시', minute: '분' } as Record<string, string>)[k]}">${list.map((x) => `<span role="option" aria-selected="${x === v[k]}">${x}</span>`).join('')}</div>`,
    )
    .join('')}<span class="ui-wheel-picker__band" aria-hidden="true"></span></div>`;

const presets: [string, string, number, number][] = [
  ['today', '오늘', 0, 0],
  ['week', '이번 주', -4, 2],
  ['last7', '지난 7일', -6, 0],
  ['month', '이번 달', -9, 21],
];
const presetChips = (p: Props, picked = 'week') =>
  `<div ${attrs('date-presets', p)} role="radiogroup" aria-label="빠른 기간" data-ui="radios">${presets.map(([v, t]) => `<button type="button" role="radio" class="ui-chip" data-value="${v}" aria-checked="${v === picked}" tabindex="${v === picked ? 0 : -1}">${t}</button>`).join('')}</div>`;

const weekStrip = (p: Props, start = '2026-12-06', value = TODAY) =>
  `<div ${attrs('week-strip', p)} data-ui="week-strip" data-start="${start}" data-value="${value}">${weekInner(start, value)}</div>`;
function weekInner(start: string, value: string) {
  const d0 = parse(start);
  return `<button type="button" class="ui-inline-calendar__step" data-step="-7" aria-label="지난 주">${icon('chevron-left')}</button><div class="ui-week-strip__days">${Array.from(
    { length: 7 },
    (_, i) => {
      const s = addDays(start, i),
        d = parse(s);
      return `<button type="button" class="ui-week-strip__day" data-date="${s}" aria-pressed="${s === value}"${s === TODAY ? ' data-today aria-current="date"' : ''}${events[s] ? ' data-dot' : ''} aria-label="${long(s)}"><small>${WD[d.getDay()]}</small><span>${d.getDate()}</span></button>`;
    },
  ).join(
    '',
  )}</div><button type="button" class="ui-inline-calendar__step" data-step="7" aria-label="다음 주">${icon('chevron-right')}</button>`;
}

export const date: Topic = {
  id: 'date',
  ko: '날짜와 시간',
  en: 'Date and time',
  group: 'parts',
  note: '날짜와 시각을 고르고 넣는 것',
  items: [
    {
      id: 'date-picker',
      ko: '데이트 피커',
      en: 'Date picker',
      also: ['날짜 선택', '달력 팝업', '캘린더 피커'],
      keywords: ['누르면 달력이 뜨는 칸', '달력에서 날짜 고르기', '달력 아이콘 칸'],
      use: '날짜 하나를 달력에서 골라 넣을 때.',
      diff: { 'inline-calendar': '칸을 눌러야 달력이 뜬다', 'date-field': '달력에서 고른다' },
      needs: ['form'],
      props: { expanded: ['false', 'true'] },
      parts: { 칸: 'field', '달력 판': 'popover', 달력: 'calendar' },
      tokens: [
        'color/surface',
        'color/press',
        'color/ink-3',
        'color/focus',
        'space/1',
        'space/2',
        'space/3',
      ],
      wide: true,
      render: (p) => pickerField('2026-12-14', p.expanded === 'true'),
    },
    {
      id: 'date-field',
      ko: '날짜 입력 칸',
      en: 'Date field',
      also: ['날짜 인풋', '연월일 칸', '세그먼트 날짜'],
      keywords: ['연 월 일을 나눠 치는 칸', '숫자로 날짜 넣기', '화살표 키로 날짜 바꾸기'],
      use: '아는 날짜를 키보드로 빨리 넣을 때.',
      diff: { 'date-picker': '달력 없이 숫자로 친다', 'text-field': '연월일 칸이 나뉜다' },
      needs: ['form'],
      props: { state: ['default', 'error', 'disabled'] },
      parts: {
        라벨: 'label',
        연: 'year',
        월: 'month',
        일: 'day',
        요일: 'weekday',
        도움말: 'helper-text',
      },
      slots: { props: ['label', 'helper-text'] },
      tokens: [
        'color/surface',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'color/focus',
        'color/danger',
        'type/body',
        'type/input-touch',
        'space/1',
        'space/2',
        'radius/s',
      ],
      wide: true,
      render: (p) => dateField(p),
    },
    {
      id: 'date-range-picker',
      ko: '기간 선택',
      en: 'Date range picker',
      also: ['레인지 피커', '기간 달력', '시작일 종료일'],
      keywords: ['시작과 끝을 고르는 달력', '날짜 두 개 사이가 칠해짐', '며칠간 고르기'],
      use: '시작일과 끝날을 함께 고를 때.',
      diff: { 'date-picker': '두 날짜와 그 사이', 'date-presets': '달력에서 직접 고른다' },
      needs: ['form'],
      props: { expanded: ['false', 'true'] },
      parts: { 라벨: 'label', 시작: 'start', 끝: 'end', 사이: 'range' },
      /* the start, the end and the days between come from the value; the label is the caller's */
      slots: { props: ['label'] },
      tokens: [
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/label',
        'space/1',
        'space/2',
        'space/3',
        'line/hair',
      ],
      wide: true,
      render: (p) => rangeField('2026-12-14', '2026-12-18', p.expanded === 'true'),
    },
    {
      id: 'month-picker',
      ko: '월 선택',
      en: 'Month picker',
      also: ['월 피커', '연월 선택'],
      keywords: ['열두 달 네모 판', '날짜 말고 달만 고르기', '연도 넘기며 달 고르기'],
      use: '날까지는 필요 없고 달만 고를 때.',
      diff: { 'date-picker': '날이 아니라 달을 고른다' },
      props: { state: ['default', 'hover'] },
      parts: { 해: 'year', 달: 'month' },
      /* slots: none; the year and the twelve months are drawn from the value */
      slots: {},
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/line-control',
        'color/cta',
        'color/cta-hover',
        'color/on-cta',
        'type/body',
        'size/hit-touch',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      render: (p) => monthPicker(p),
    },
    {
      id: 'time-picker',
      ko: '시간 선택',
      en: 'Time picker',
      also: ['타임 피커', '시각 선택'],
      keywords: ['시계 아이콘 칸', '30분 단위 시각 목록', '회의 시각 고르기'],
      use: '정해진 간격의 시각 하나를 고를 때.',
      diff: { 'wheel-picker': '목록에서 고른다', select: '시각을 간격대로 늘어놓는다' },
      needs: ['form'],
      props: { expanded: ['false', 'true'], state: ['default', 'disabled'] },
      parts: { 칸: 'field', '시각 목록': 'listbox' },
      tokens: ['color/surface', 'color/press', 'color/ink-3', 'color/focus', 'space/1', 'space/2'],
      wide: true,
      render: (p) => timePicker(p),
    },
    {
      id: 'wheel-picker',
      ko: '휠 피커',
      en: 'Wheel picker',
      also: ['드럼 피커', '롤 피커', '스크롤 피커'],
      keywords: ['위아래로 굴리는 숫자 기둥', '휴대폰 알람 시간 고르기', '가운데 줄에 걸린 값'],
      use: '휴대폰에서 손가락으로 굴려 값을 고를 때.',
      diff: {
        'time-picker': '굴려서 가운데에 맞춘다',
        'number-stepper': '여러 기둥을 함께 굴린다',
      },
      parts: { 기둥: 'column', '가운데 띠': 'selection-band' },
      tokens: [
        'color/hover',
        'color/ink',
        'color/ink-3',
        'type/body',
        'space/1',
        'space/2',
        'size/hit-touch',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => wheel(p),
      stage: () =>
        `<div class="demo-phone" data-edge="bottom"><p class="demo-date-phone__head">알림 시각 <b class="ui-tabular" data-wheel-out>오후 2:30</b></p>${wheel({})}</div>`,
    },
    {
      id: 'date-presets',
      ko: '빠른 기간',
      en: 'Date presets',
      also: ['프리셋', '기간 바로가기', '퀵 레인지'],
      keywords: ['오늘 이번 주 같은 알약', '눌러서 기간 한 번에', '지난 7일 단추'],
      use: '자주 쓰는 기간을 한 번에 고를 때.',
      diff: {
        'date-range-picker': '정해 둔 기간만 누른다',
        'segmented-control': '고르면 날짜가 바뀐다',
      },
      parts: { '기간 알약': 'preset-chip', '고른 기간': 'range-readout' },
      /* slots: none; the chips come from a data prop, and the readout of the dates is the caller's own line */
      slots: {},
      tokens: ['color/press', 'color/ink', 'space/2'],
      wide: true,
      render: (p) => presetChips(p),
      stage: () =>
        `<div class="demo-date-stack" data-ui="date-presets-demo">${presetChips({})}<p class="demo-date-readout"><span>보는 기간</span><b class="ui-tabular" data-out>${short(addDays(TODAY, -4))} – ${short(addDays(TODAY, 2))}</b><i class="ui-tabular" data-n>7일</i></p></div>`,
    },
    {
      id: 'week-strip',
      ko: '주간 띠',
      en: 'Week strip',
      also: ['위클리 캘린더', '주간 달력', '날짜 띠'],
      keywords: ['한 주 일곱 날 한 줄', '요일과 날짜가 나란히', '옆으로 넘기는 주'],
      use: '한 주 안에서 날을 바꿔 가며 볼 때.',
      diff: { 'inline-calendar': '한 주만 한 줄로', 'top-tabs': '날짜로 넘긴다' },
      parts: { 요일: 'weekday', 날짜: 'day', 넘기기: 'step' },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line-control',
        'color/cta',
        'color/on-cta',
        'type/small',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      /* a day other than today is chosen, so both marks are seen */
      render: (p) => weekStrip(p, '2026-12-06', '2026-12-08'),
      stage: () =>
        `<div class="demo-screen demo-date-week" data-ui="week-agenda">${weekStrip({})}<p class="demo-date-agenda" data-agenda>${agenda(TODAY)}</p></div>`,
    },
    {
      id: 'inline-calendar',
      ko: '인라인 달력',
      en: 'Inline calendar',
      also: ['캘린더', '월 달력', '달력 보기'],
      keywords: ['화면에 펼쳐 둔 달력', '한 달이 다 보이는 칸', '일정 점이 찍힌 달력'],
      use: '한 달을 펼쳐 두고 날짜와 일정을 볼 때.',
      diff: { 'date-picker': '늘 펼쳐져 있다', 'week-strip': '한 달을 다 본다' },
      props: { dots: ['true', 'false'] },
      labels: { dots: '일정 점' },
      parts: { 머리: 'header', 요일: 'weekday', 날: 'day', 오늘: 'today', '일정 점': 'event-dot' },
      /* slots: none; the month, the chosen day and the event days are data props */
      slots: {},
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line-control',
        'color/cta',
        'color/cta-hover',
        'color/on-cta',
        'type/body',
        'type/small',
        'space/1',
        'space/2',
        'size/control-s',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => calendar({ month: '2026-12', value: '2026-12-14', dots: p.dots === 'true' }),
      stage: () =>
        `<div class="demo-screen demo-date-cal" data-ui="calendar-agenda"><div class="demo-date-cal__scroll">${calendar({ month: '2026-12', value: TODAY, dots: true })}</div><p class="demo-date-agenda" data-agenda>${agenda(TODAY)}</p></div>`,
    },
    {
      id: 'month-view',
      ko: '월 일정',
      en: 'Month view',
      also: ['일정 달력', '큰 달력', '월간 일정'],
      keywords: [
        '칸마다 일정 이름이 적힌 달력',
        '며칠에 마감이 몇 개인지',
        '화면을 채우는 큰 달력',
        '지연 개수가 보이는 달력',
      ],
      use: '한 달의 일정 이름과 마감 개수를 날짜 칸에서 읽을 때. 그날의 내용은 옆이나 아래에 따로 둔다.',
      rules: [
        '칸에는 이름을 둘까지 적고, 더 있으면 몇 개 더 있는지 적는다. 나머지는 고른 날의 목록에서 보인다.',
        '자리가 좁으면(휴대폰) 이름은 점이 되고, 지연과 마감은 표지와 수로 남는다.',
      ],
      diff: {
        'inline-calendar': '날짜를 고르는 것이 아니라 일정을 읽는다. 놓인 자리의 폭을 채운다',
        'week-strip': '한 달을 다 본다',
      },
      needs: ['basics'],
      props: { form: ['auto', 'narrow'] },
      labels: { form: '모양', auto: '자리 폭 따라', narrow: '좁은 자리' },
      parts: {
        머리: 'head',
        달: 'title',
        '머리 단추': 'action',
        넘기기: 'steps',
        요일: 'weekday',
        날: 'day',
        날짜: 'date',
        '일정 이름': 'name',
        '더 있음': 'more',
        개수: 'count',
      },
      /* the month, the chosen day and what each day holds are data props */
      slots: { props: ['action'] },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'color/cta',
        'color/on-cta',
        'color/danger',
        'type/title',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'radius/s',
        'radius/m',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => monthView(p),
      /* the cell shows a piece: the month in its narrow form, which scrolls inside the cell */
      stage: () => `<div class="demo-date-month">${monthView({ form: 'narrow' })}</div>`,
    },
  ],
};

function agenda(s: string) {
  return `<b>${long(s)}</b>${events[s] ? `<span>${icon('clock', 's')}14:00 ${events[s]}</span>` : '<span class="demo-date-none">일정 없음</span>'}`;
}

/* ---------- behaviour ---------- */

/* calendar: steps months and picks a day (data-mode="range": the first press starts, the second ends) */
UI.part('calendar', (el) => {
  const draw = () => {
    el.innerHTML = gridHTML({
      month: el.dataset.month,
      value: el.dataset.value,
      from: el.dataset.from,
      to: el.dataset.to,
      dots: 'dots' in el.dataset,
    });
  };
  on(el, 'click', (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      const d = parse(el.dataset.month + '-01');
      d.setMonth(d.getMonth() + +step.dataset.step);
      el.dataset.month = iso(d).slice(0, 7);
      draw();
      $(`[data-step="${step.dataset.step}"]`, el).focus();
      return;
    }
    const day = e.target.closest('[data-date]');
    if (!day) return;
    const s = day.dataset.date;
    if (el.dataset.mode === 'range') {
      if (!el.dataset.from || el.dataset.to) {
        el.dataset.from = s;
        delete el.dataset.to;
      } else if (s < el.dataset.from) {
        el.dataset.to = el.dataset.from;
        el.dataset.from = s;
      } else el.dataset.to = s;
    } else el.dataset.value = s;
    if (s.slice(0, 7) !== el.dataset.month) el.dataset.month = s.slice(0, 7);
    draw();
    const again = $(`[data-date="${s}"]`, el);
    if (again) again.focus();
    el.dispatchEvent(
      new CustomEvent('ui-date', {
        bubbles: true,
        detail: { value: el.dataset.value, from: el.dataset.from, to: el.dataset.to },
      }),
    );
  });
  on(el, 'keydown', (e) => {
    const day = e.target.closest('[data-date]'),
      k = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[
        e.key
      ];
    if (!day || !k) return;
    e.preventDefault();
    const s = addDays(day.dataset.date, k);
    if (s.slice(0, 7) !== el.dataset.month) {
      el.dataset.month = s.slice(0, 7);
      draw();
    }
    const t = $(`[data-date="${s}"]`, el);
    if (t) t.focus();
  });
});

/* month-view: the steps and 오늘 turn the month, a press chooses a day, the keys move among the days */
UI.part('month-view', (el) => {
  const draw = (focus?: string) => {
    el.innerHTML = viewInner(el.dataset.month!, el.dataset.value);
    const day = focus && $(`[data-date="${focus}"]`, el);
    if (!day) return;
    $('[data-date][tabindex="0"]', el).tabIndex = -1;
    day.tabIndex = 0;
    day.focus();
  };
  const choose = (s: string) => {
    el.dataset.value = s;
    el.dataset.month = s.slice(0, 7);
    draw(s);
    el.dispatchEvent(new CustomEvent('ui-date', { bubbles: true, detail: { value: s } }));
  };
  on(el, 'click', (e) => {
    const step = e.target.closest('[data-step]'),
      day = e.target.closest('[data-date]');
    if (step) {
      el.dataset.month = addMonths(el.dataset.month!, +step.dataset.step);
      draw();
      $(`[data-step="${step.dataset.step}"]`, el).focus();
    } else if (e.target.closest('[data-now]')) choose(TODAY);
    else if (day) choose(day.dataset.date);
  });
  on(el, 'keydown', (e) => {
    const day = e.target.closest('[data-date]'),
      to = day && dayKey(day.dataset.date, e.key);
    if (!to) return;
    e.preventDefault();
    el.dataset.month = to.slice(0, 7);
    draw(to);
  });
});

/* date-pop: a popover panel stays under the button that opens it */
const place = (button: El, panel: HTMLElement) => {
  const r = button.getBoundingClientRect(),
    p = panel.getBoundingClientRect(),
    gap = 4;
  let top = r.bottom + gap;
  if (top + p.height > innerHeight - 8) top = Math.max(8, r.top - gap - p.height);
  panel.style.left = Math.max(8, Math.min(r.left, innerWidth - p.width - 8)) + 'px';
  panel.style.top = top + 'px';
};
const popover = (el: El, onOpen: (panel: HTMLElement) => void) => {
  const button = $('[popovertarget]', el),
    panel = button && document.getElementById(button.getAttribute('popovertarget')!);
  if (!panel) return null;
  on(panel, 'toggle', (e) => {
    const open = e.newState === 'open';
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      place(button, panel);
      if (onOpen) onOpen(panel);
    }
  });
  addEventListener('resize', () => {
    if (panel.matches(':popover-open')) place(button, panel);
  });
  return {
    button,
    panel,
    close: () => {
      panel.hidePopover();
      button.focus();
    },
  };
};

UI.part('date-picker', (el) => {
  const pop = popover(el, (panel) => {
    const d = $('[aria-pressed="true"]', panel) || $('[data-today]', panel);
    if (d) d.focus();
  });
  if (!pop) return;
  on(pop.panel, 'ui-date', (e) => {
    $('.ui-date-picker__value', el).textContent = long(e.detail.value);
    pop.close();
  });
});

UI.part('date-range-picker', (el) => {
  const pop = popover(el, (panel) => {
    const d = $('[data-edge="start"]', panel) || $('[data-today]', panel);
    if (d) d.focus();
  });
  if (!pop) return;
  const note = $('.ui-date-range-picker__note', pop.panel);
  on(pop.panel, 'ui-date', (e) => {
    const { from, to } = e.detail;
    if (!to) {
      note.textContent = `${short(from)} 부터, 끝날을 고르세요`;
      return;
    }
    note.textContent = `${short(from)} – ${short(to)} · ${dayCount(from, to)}일`;
    $('.ui-date-range-picker__value', el).innerHTML =
      `<b>${short(from)}</b><i>–</i><b>${short(to)}</b><em>${dayCount(from, to)}일</em>`;
    setTimeout(pop.close, 300);
  });
});

/* date-field: three number boxes; arrows step a box, two digits move on, the weekday follows */
UI.part('date-field', (el) => {
  const [y, m, d] = $$('input', el) as [El, El, El],
    box = $('.ui-date-field__box', el),
    wd = $('.ui-date-field__wd', el),
    help = $('.ui-help', el);
  const hint = help.innerHTML;
  const check = () => {
    const Y = +y.value,
      M = +m.value,
      D = +d.value,
      dt = new Date(Y, M - 1, D);
    const ok =
      y.value.length === 4 &&
      M >= 1 &&
      M <= 12 &&
      D >= 1 &&
      dt.getMonth() === M - 1 &&
      dt.getDate() === D;
    /* wrong only once every box is full: a year being retyped is not an error yet */
    const wrong = !ok && y.value.length === 4 && !!(m.value && d.value);
    [box, y, m, d].forEach((x) => x.setAttribute('aria-invalid', String(wrong)));
    wd.textContent = ok ? `(${WD[dt.getDay()]})` : '';
    if (!wrong) {
      help.removeAttribute('data-tone');
      help.innerHTML = hint;
    } else {
      help.dataset.tone = 'error';
      help.innerHTML =
        icon('alert', 's') +
        (M < 1 || M > 12 ? '월은 1부터 12까지입니다' : `${M}월에는 ${D}일이 없습니다`);
    }
  };
  const lim: Record<string, [number, number]> = { y: [1900, 2100], m: [1, 12], d: [1, 31] };
  [y, m, d].forEach((inp, i, all) => {
    on(inp, 'keydown', (e) => {
      const k = ({ ArrowUp: 1, ArrowDown: -1 } as Record<string, number>)[e.key];
      if (k) {
        e.preventDefault();
        const [lo, hi] = lim[inp.dataset.seg!]!;
        let v = (+inp.value || 0) + k;
        if (v > hi) v = lo;
        if (v < lo) v = hi;
        inp.value = inp.dataset.seg === 'y' ? String(v) : pad(v);
        check();
      }
      if (e.key === 'ArrowRight' && inp.selectionStart === inp.value.length && all[i + 1]) {
        e.preventDefault();
        all[i + 1]!.focus();
        all[i + 1]!.select();
      }
      if (e.key === 'ArrowLeft' && inp.selectionStart === 0 && all[i - 1]) {
        e.preventDefault();
        all[i - 1]!.focus();
        all[i - 1]!.select();
      }
      if (e.key === 'Backspace' && !inp.value && all[i - 1]) {
        e.preventDefault();
        all[i - 1]!.focus();
      }
    });
    on(inp, 'input', () => {
      inp.value = inp.value.replace(/\D/g, '');
      if (inp.value.length >= +inp.maxLength && all[i + 1]) {
        all[i + 1]!.focus();
        all[i + 1]!.select();
      }
      check();
    });
    on(inp, 'focus', () => inp.select());
    on(inp, 'blur', () => {
      if (inp.dataset.seg !== 'y' && inp.value.length === 1) {
        inp.value = pad(inp.value);
        check();
      }
    });
  });
  on(box, 'click', (e) => {
    if (e.target === box) y.focus();
  });
});

/* month-picker: steps years and picks a month */
UI.part('month-picker', (el) => {
  on(el, 'click', (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      const y = +el.dataset.year! + +step.dataset.step;
      el.dataset.year = y as any;
      $('.ui-month-picker__head b', el).textContent = y as any;
      $$('[data-month]', el).forEach((b, i) => {
        const v = `${y}-${pad(i + 1)}`;
        b.dataset.month = v;
        b.setAttribute('aria-pressed', String(v === el.dataset.value));
        b.toggleAttribute('data-now', v === TODAY.slice(0, 7));
      });
      return;
    }
    const b = e.target.closest('[data-month]');
    if (!b) return;
    el.dataset.value = b.dataset.month;
    $$('[data-month]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  });
});

/* time-picker: a listbox of times in a popover */
UI.part('time-picker', (el) => {
  const pop = popover(el, (panel) => {
    const o = $('[aria-selected="true"]', panel) || $('[role=option]', panel);
    o.scrollIntoView({ block: 'center' });
    o.focus();
  });
  if (!pop) return;
  const pick = (o: El) => {
    $$('[role=option]', pop.panel).forEach((x) => x.setAttribute('aria-selected', String(x === o)));
    $('.ui-time-picker__value', el).textContent = o.dataset.time!;
    pop.close();
  };
  on(pop.panel, 'click', (e) => {
    const o = e.target.closest('[role=option]');
    if (o) pick(o);
  });
  on(pop.panel, 'keydown', (e) => {
    UI.rove(pop.panel, '[role=option]', e);
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const o = document.activeElement!.closest('[role=option]') as El | null;
      if (o) pick(o);
    }
  });
});

/* wheel-picker: each column scrolls and snaps; the option in the band is the value */
UI.part('wheel-picker', (el) => {
  const out = el.parentElement && $('[data-wheel-out]', el.parentElement);
  const cols = $$('.ui-wheel-picker__col', el);
  const value = (c: El) => $('[aria-selected="true"]', c).textContent;
  const say = () => {
    if (out) out.textContent = `${value(cols[0]!)} ${value(cols[1]!)}:${value(cols[2]!)}`;
  };
  cols.forEach((c) => {
    const opts = $$('[role=option]', c);
    const h = () => opts[0]!.offsetHeight;
    const jump = (o: El, smooth: boolean) =>
      c.scrollTo({ top: o.offsetTop - opts[0]!.offsetTop, behavior: smooth ? 'smooth' : 'auto' });
    let t = 0;
    on(c, 'scroll', () => {
      const i = Math.max(0, Math.min(opts.length - 1, Math.round(c.scrollTop / h())));
      opts.forEach((o, j) => o.setAttribute('aria-selected', String(j === i)));
      clearTimeout(t);
      t = window.setTimeout(say, 60);
    });
    on(c, 'click', (e) => {
      const o = e.target.closest('[role=option]');
      if (o) jump(o, true);
    });
    on(c, 'keydown', (e) => {
      const k = ({ ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key];
      if (!k) return;
      e.preventDefault();
      const i = opts.findIndex((o) => o.getAttribute('aria-selected') === 'true');
      jump(opts[Math.max(0, Math.min(opts.length - 1, i + k))]!, true);
    });
    /* drag with the pointer, as a finger would */
    let y0: number | null = null,
      s0 = 0;
    on(c, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      y0 = e.clientY;
      s0 = c.scrollTop;
      c.dataset.drag = '';
    });
    on(c, 'pointermove', (e) => {
      if (y0 === null) return;
      if (Math.abs(e.clientY - y0) > 3 && !c.hasPointerCapture(e.pointerId))
        c.setPointerCapture(e.pointerId);
      c.scrollTop = s0 - (e.clientY - y0);
    });
    const end = () => {
      if (y0 === null) return;
      y0 = null;
      delete c.dataset.drag;
      jump(opts[Math.round(c.scrollTop / h())]!, true);
    };
    on(c, 'pointerup', end);
    on(c, 'pointercancel', end);
    requestAnimationFrame(() => jump($('[aria-selected="true"]', c), false));
  });
});

/* date-presets-demo (sample): a preset writes its dates under the chips */
UI.part('date-presets-demo', (el) => {
  on(el, 'ui-pick', (e) => {
    const [, , a, b] = presets.find((x) => x[0] === e.detail.dataset.value)!;
    const from = addDays(TODAY, a),
      to = addDays(TODAY, b);
    $('[data-out]', el).textContent = a === b ? short(from) : `${short(from)} – ${short(to)}`;
    $('[data-n]', el).textContent = `${dayCount(from, to)}일`;
  });
});

/* week-strip: steps a week and picks a day */
UI.part('week-strip', (el) => {
  on(el, 'click', (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      el.dataset.start = addDays(el.dataset.start!, +step.dataset.step);
      el.innerHTML = weekInner(el.dataset.start!, el.dataset.value!);
      $(`[data-step="${step.dataset.step}"]`, el).focus();
      return;
    }
    const day = e.target.closest('[data-date]');
    if (!day) return;
    el.dataset.value = day.dataset.date;
    $$('[data-date]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === day)));
    el.dispatchEvent(
      new CustomEvent('ui-date', { bubbles: true, detail: { value: day.dataset.date } }),
    );
  });
});

/* week-agenda, calendar-agenda (samples): the line under the days shows the picked day's plan */
const agendaPart = (el: El) =>
  on(el, 'ui-date', (e) => {
    $('[data-agenda]', el).innerHTML = agenda(e.detail.value);
  });
UI.part('week-agenda', agendaPart);
UI.part('calendar-agenda', agendaPart);
