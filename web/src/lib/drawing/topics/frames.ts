/* Topic: 도면의 틀 (Sheet and frame). Registry and drawing; the look is in frames.css.
   Same pattern as orient.ts: a mark function returns a <g ${attrs(id, p)} data-mark>, render(p)
   puts it on UI.draw.sheet. A catalogue cell fits the item's view whole; the item's zoom is used
   only by the right panel's preview. Line weights and text heights are roles or locals in CSS.

   The office's A3 sheet, measured on its delivered working drawings (A3, 2023): the frame 10 mm inside the paper and
   20 at the binding side, a strip 45 wide at its right with the cells of stripCells. The band at the foot (26 high) is
   the older horizontal form; its cells are inferred. Both are on a landscape A3. No cell holds a person's name: the
   cell DRAWN BY holds the office's. */
import { UI, type Topic, type Props } from '../../ui/ui';
import { roleHost } from '../../ui/role-host';
import '../draw';
import { building as B } from '../building';

const { attrs } = UI;
const D = UI.draw;
const f = D.f;

/** Whose sheet it is, in one place: the name in DRAWN BY; the mark of screens and boards (ink, white); the mark of the
    title strip, the one the office's drawing set draws there (sheetInk, sheetWhite); and the office's web address and
    address in the cell under it (the user's choice, 2026-12-15, issue #318, knowing the repository is public). Another
    office, or a project, sets its own: Object.assign(UI.draw.office, {...}). */
D.office = {
  name: '삶것',
  ink: '/images/brand/mark-ink.png',
  white: '/images/brand/mark-white.png',
  sheetInk: '/images/brand/sheet-mark-ink.svg',
  sheetWhite: '/images/brand/sheet-mark-white.svg',
  web: 'www.lifethings.in',
  address: [
    '서울특별시 강남구',
    '도산대로25길 36 2층',
    '2nd floor, 36,',
    'Dosan-daero 25-gil,',
    'Gangnam-gu, Seoul',
  ] as string[],
};

/* ---------- sheet geometry, paper mm ---------- */
const PAPER: Record<string, [number, number]> = {
  a3: [420, 297],
  a2: [594, 420],
  a1: [841, 594],
}; /* ISO 216 A-series */
const MARGIN = 10,
  BIND = 20;
const STRIP_V = 45,
  STRIP_H = 26;
/* for A2 and A1 the source gives no numbers: the same margins and the same fixed-size strip
   are assumed (inferred; a title block keeps its size on every paper) */
const frameOf = (W: number, H: number, form: string) => {
  const fr = { x0: BIND, y0: MARGIN, x1: W - MARGIN, y1: H - MARGIN };
  const field =
    form === 'vertical' ? { ...fr, x1: fr.x1 - STRIP_V } : { ...fr, y1: fr.y1 - STRIP_H };
  return { W, H, fr, field };
};

/* ---------- the title block's cells (generic values, no project) ---------- */
const FIELDS: Record<string, [string, string | (() => string)]> = {
  note: ['NOTE', ''],
  project: ['PROJECT TITLE', '○○ 신축 공사'],
  name: ['DRAWING TITLE', '1층 평면도'],
  drawn: ['DRAWN BY', () => D.office.name],
  scale: ['SCALE', '1/100 (A3)'],
  sheets: ['SHEETS', '11'],
  date: ['DATE', '2026.12'],
  place: ['LOCATION', '○○시 ○○동'],
  number: ['DRAWING NO.', '01'],
};
/** the sheet's notes when it gives none (UI.draw.a3.sheet, notes) */
const NOTES = ['치수 단위 : mm', '지시선 끝 : 점은 면과 재료,\n화살표는 모서리와 선'];
/* where the office's drawing set writes in the strip, paper mm from a cell's top: a label, a value in a low cell, the
   two lines of the project, the notes, the mark's box (its file is the office's own) */
const AT = {
  label: 2.0,
  labelNote: 2.6,
  labelProject: 2.1,
  low: 4.65,
  project: [9.0, 14.4],
  note: 7.4,
};
const MARK_BOX = [1.48, 1.649, 42.321, 20.235];
type Cell = [x: number, y: number, w: number, h: number, key: string];
const REVISIONS = 7;

/* the strip at the right: the mark and the notes hang from the frame's top, the rest stands on its foot, so a larger
   paper only gives the notes more room */
const stripCells = (x: number, y0: number, y1: number): Cell[] => {
  const foot = (d: number) => y1 - d;
  const row = (d: number, h: number, key: string): Cell => [x, foot(d), STRIP_V, h, key];
  return [
    [x, y0, STRIP_V, 23.6, 'mark'],
    [x, y0 + 23.6, STRIP_V, 15.4, 'office'],
    [x, y0 + 39, STRIP_V, foot(95.8) - y0 - 39, 'note'],
    row(95.8, 6 * (REVISIONS + 1), 'revisions'),
    row(47.8, 18.1, 'project'),
    row(29.7, 5.9, 'name'),
    [x, foot(23.8), 22.5, 5.9, 'drawn'],
    [x + 22.5, foot(23.8), 22.5, 5.9, 'scale'],
    [x, foot(17.9), 22.5, 5.9, 'sheets'],
    [x + 22.5, foot(17.9), 22.5, 5.9, 'date'],
    row(12, 6, 'place'),
    row(6, 6, 'number'),
  ];
};
const bandCells = (xr: number, yb: number): Cell[] => {
  const [s, t] = [xr - 203, yb - STRIP_H];
  return [
    [s, t, 22, 26, 'mark'],
    [s + 22, t, 50, 26, 'project'],
    [s + 72, t, 45, 26, 'name'],
    [s + 117, t, 30, 26, 'number'],
    [s + 147, t, 28, 13, 'scale'],
    [s + 147, t + 13, 28, 13, 'date'],
    [s + 175, t, 28, 13, 'drawn'],
    [s + 175, t + 13, 28, 13, 'sheets'],
  ];
};

/* rough text length in em, for the grey bars that stand in for text on a whole-sheet view */
const ems = (s: string) =>
  [...s].reduce((n, ch) => n + (/[ㄱ-힣○]/.test(ch) ? 1 : ch === ' ' ? 0.3 : 0.58), 0);

/* the block's contents. text: real text; bars: grey bars where the text would be (whole sheet) */
const blockBody = (
  cells: Cell[],
  mode: string,
  cls: string,
  p: Props,
  own: Record<string, string> = {},
  noteRows: string[] = NOTES,
) =>
  cells
    .map(([x, y, w, h, k]) => {
      const cell = `<path class="${cls}__cell" d="${D.rect(f(x), f(y), f(w), f(h))}"/>`;
      if (k === 'mark') {
        const src = p.theme === 'deck-dark' ? D.office.sheetWhite : D.office.sheetInk;
        /* the drawing set's box in a strip as wide as its; in a narrower cell (the band) the mark fills the cell */
        const [mx, my, mw, mh] = (
          w >= MARK_BOX[0]! + MARK_BOX[2]! ? MARK_BOX : [1, 1, w - 2, h - 2]
        ) as [number, number, number, number];
        return (
          cell +
          (p.mark === 'empty'
            ? ''
            : `<image class="${cls}__mark" href="${src}" x="${f(x + mx)}" y="${f(y + my)}" width="${f(mw)}" height="${f(mh)}" preserveAspectRatio="xMinYMid meet"/>`)
        );
      }
      if (k === 'office')
        /* a whole sheet shown small draws grey bars where the words would be, as in the other cells */
        return (
          cell +
          (
            [
              [D.office.web, 'web', 1, 3],
              ...(D.office.address as string[]).map((s, i) => [s, 'address', 23.4, 3 + 2.7 * i]),
            ] as [string, string, number, number][]
          )
            .filter(([s]) => s)
            .map(([s, c, dx, dy]) =>
              mode === 'bars'
                ? `<rect class="${cls}__bar" data-t="label" x="${f(x + dx)}" y="${f(y + dy)}" style="--_em:${f(ems(s))}"/>`
                : `<text class="draw-tx ${cls}__${c}" x="${f(x + dx)}" y="${f(y + dy)}">${s}</text>`,
            )
            .join('')
        );
      if (k === 'revisions')
        return `<g transform="translate(${f(x)} ${f(y)})">${D.revision({ rows: REVISIONS, bars: String(mode === 'bars') })}</g>`;
      const [label, given] = FIELDS[k]!;
      const value = own[k] ?? (typeof given === 'function' ? given() : given);
      const kind = k === 'project' ? 'project' : 'value';
      const low = h < 7; /* a low cell: the value at its right end, on the cell's foot */
      const lx = f(x + 0.9),
        ly = f(y + (low ? AT.label : k === 'note' ? AT.labelNote : AT.labelProject));
      const two = k === 'project' && value.includes('\n');
      const [vx, vy, anchor] = low
        ? [f(x + w - 1.5), f(y + AT.low), 'end']
        : [f(x + w / 2), f(y + (two ? AT.project[0]! : h / 2 + 1.6)), 'middle'];
      if (mode === 'bars')
        return (
          cell +
          `<rect class="${cls}__bar" data-t="label" x="${lx}" y="${ly}" style="--_em:${f(ems(label))}"/>` +
          (value
            ? `<rect class="${cls}__bar" data-t="${kind}" data-anchor="${anchor}" x="${vx}" y="${vy}" style="--_em:${f(ems(value))}"/>`
            : '')
        );
      let notes = '';
      if (k === 'note') {
        let row = 0;
        notes = noteRows
          .map((n, i) =>
            n
              .split('\n')
              .map((s, j) => {
                const ty = f(y + AT.note + 2.9 * row++ + 0.4 * i);
                return (
                  (j
                    ? ''
                    : `<text class="draw-tx ${cls}__note" data-anchor="end" x="${f(x + 3.7)}" y="${ty}">${i + 1}.</text>`) +
                  `<text class="draw-tx ${cls}__note" x="${f(x + 4.4)}" y="${ty}">${s}</text>`
                );
              })
              .join(''),
          )
          .join('');
      }
      return (
        cell +
        `<text class="draw-tx ${cls}__label" x="${lx}" y="${ly}">${label}</text>` +
        (two
          ? value
              .split('\n')
              .slice(0, 2)
              .map(
                (s, i) =>
                  `<text class="draw-tx ${cls}__${i ? 'project-2' : 'project'}" data-anchor="middle" x="${vx}" y="${f(y + AT.project[i]!)}">${s}</text>`,
              )
              .join('')
          : value
            ? `<text class="draw-tx ${cls}__${kind}" data-key="${k}" data-anchor="${anchor}" x="${vx}" y="${vy}">${value}</text>`
            : '') +
        notes
      );
    })
    .join('');

/* screen px per paper mm: the preview's zoom, or (in a cell, which fits the view) an estimate
   from the wide cell's well, about 535 x 184 px */
const zpx = (view: number[]) =>
  +UI.draw.zoomNow! ? +UI.draw.zoomNow! * D.PX : Math.min(535 / view[2]!, 184 / view[3]!);

/* ---------- title block ----------
   Drawn on the A3 sheet of its form. The frame, the field/strip line and the paper edge are
   context around the mark; the mark (data-mark) is the block of cells and fields. The strip is as high as the sheet, so
   it is shown in parts: its foot with the fields, its head with the mark and the notes, or whole. */
const titleBlock = (p: Props) => {
  const form = p.orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const { fr, field } = frameOf(420, 297, form);
  const part = form === 'vertical' ? p.part || 'fields' : 'band';
  const all = form === 'vertical' ? stripCells(field.x1, fr.y0, fr.y1) : bandCells(fr.x1, fr.y1);
  const HEAD = ['mark', 'office'];
  const cells = all.filter(([, , , , k]) =>
    part === 'fields'
      ? ![...HEAD, 'note', 'revisions'].includes(k)
      : part === 'head'
        ? HEAD.includes(k)
        : true,
  );
  /* the head shows the first 26 mm of the notes' cell, which runs on to the revision table */
  if (part === 'head') cells.push([field.x1, fr.y0 + 39, STRIP_V, 26, 'note']);
  const view = {
    fields: [358, 234, 64, 56],
    head: [358, 6, 64, 72],
    whole: [355, 4, 66, 289],
    band: [203, 257, 220, 34],
  }[part as 'fields' | 'head' | 'whole' | 'band'];
  const sep =
    form === 'vertical' ? `M${field.x1} ${fr.y0}V${fr.y1}` : `M${fr.x0} ${field.y1}H${fr.x1}`;
  const ctx =
    `<g class="draw-title-block__context" style="--_zpx:${f(zpx(view))}">` +
    `<path class="draw-frame__edge" d="${D.rect(0, 0, 420, 297)}"/>` +
    `<path class="draw-frame__line" d="${D.rect(fr.x0, fr.y0, fr.x1 - fr.x0, fr.y1 - fr.y0)}${sep}"/></g>`;
  return D.sheet(
    { ground: 'none', view, theme: p.theme, label: 'A3 도면의 표제란' },
    ctx +
      `<g ${attrs('title-block', p)} data-mark>${blockBody(cells, 'text', 'draw-title-block', p)}</g>`,
  );
};

/* ---------- sheet frame ----------
   The whole sheet: paper edge, margins, frame line, drawing field, title block strip. A
   landscape sheet takes the strip at the right; a portrait sheet takes the band at the bottom (inferred).
   Nothing on a whole sheet is read, so the fields are grey bars, not text. */
const sheetFrame = (p: Props) => {
  const [a, b] = PAPER[p.paper] || PAPER.a3!;
  const [W, H] = p.orientation === 'portrait' ? [b, a] : [a, b];
  const form = p.orientation === 'portrait' ? 'horizontal' : 'vertical';
  const { fr, field } = frameOf(W, H, form);
  const m = H * 0.03,
    view = [-m, -m, W + 2 * m, H + 2 * m];
  const sep =
    form === 'vertical' ? `M${field.x1} ${fr.y0}V${fr.y1}` : `M${fr.x0} ${field.y1}H${fr.x1}`;
  const cells = form === 'vertical' ? stripCells(field.x1, fr.y0, fr.y1) : bandCells(fr.x1, fr.y1);
  const body =
    `<path class="draw-frame__edge" d="${D.rect(0, 0, W, H)}"/>` +
    `<path class="draw-frame__line" d="${D.rect(fr.x0, fr.y0, fr.x1 - fr.x0, fr.y1 - fr.y0)}${sep}"/>` +
    `<g class="draw-sheet-frame__block">${blockBody(cells, 'bars', 'draw-sheet-frame', p)}</g>`;
  return D.sheet(
    { ground: 'none', view, theme: p.theme, label: `${p.paper.toUpperCase()} 도면 한 장` },
    `<g ${attrs('sheet-frame', p)} data-mark style="--_zpx:${f(zpx(view))}">${body}</g>`,
  );
};

/* ---------- a drawing on its sheet ----------
   The office's A3 sheet round a drawing in sheet coordinates, the strip written. cells: the drawing's own values, by the
   names of FIELDS (name, scale, number ...). What the sheet itself draws is in draw-sheet-own, so that a check can tell
   it from the drawing. over: what stands above the drawing and no switch hides, the key map. */
const A3 = frameOf(420, 297, 'vertical');
D.a3 = {
  w: A3.W,
  h: A3.H,
  field: A3.field,
  sheet: (
    svg: string,
    cells: Record<string, string>,
    {
      over = '',
      theme = 'paper',
      notes = NOTES,
    }: { over?: string; theme?: string; notes?: string[] } = {},
  ): string => {
    const { fr, field } = A3;
    const strip = blockBody(
      stripCells(field.x1, fr.y0, fr.y1),
      'text',
      'draw-title-block',
      { theme, mark: 'office' },
      cells,
      notes,
    );
    return (
      '<g class="draw-sheet-own draw-title-block">' +
      `<path class="draw-frame__line" d="${D.rect(fr.x0, fr.y0, fr.x1 - fr.x0, fr.y1 - fr.y0)}"/>` +
      `${strip}</g>${svg}${over}`
    );
  },
};

/* ---------- drawing box ----------
   At 1:300 the plot is a building drawing with its own pens (building.ts), so rule and factor do not apply. A CAD plot placed 1:1 in a page box (the plotted paper equals the box). The plot is the
   shared sample drawn at the chosen scale: 1:300 the plan, 1:1200 the site, 1:5000 the site
   shrunk by 1200/5000. Pens follow UI.draw.pen through the sheet's pen factor (--_k); the
   plot's own shrink (--_g) is divided out in CSS so a pen keeps its paper weight. Beside the
   box: the scale and rule as a note, and a ladder of the eight pen tiers at that scale and
   rule, all in ink so only the weight differs. rotation 90 turns the plot so CAD +x (taken as
   north, as in the firm's CAD files) points up; the north arrow in the box says which way. */
const TIERS: [string, string][] = [
  ['cut', '벽, 구조'],
  ['outline', '윤곽'],
  ['opening', '창, 문'],
  ['mark', '기호, 그리드'],
  ['elevation', '입면'],
  ['grey', '회색 펜'],
  ['faint', '길, 5 m 등고선'],
  ['hair', '1 m 등고선, 주차'],
];
/* the pens of a building drawing, as line types */
const PENS = ['cut', 'part', 'seen', 'furniture', 'context', 'axis', 'above', 'hidden'];
const BOX: [number, number, number, number] = [2, 2, 100, 46];
const DB_VIEW = [0, 0, 150, 50];
const PLOT: Record<number, { ground: string; c: [number, number] }> = {
  300: { ground: 'plan', c: [100, 70] },
  1200: { ground: 'site', c: [105, 60] },
  5000: { ground: 'site', c: [108, 58] },
};
const role = (n: string, d: number) => {
  try {
    const v = parseFloat(getComputedStyle(roleHost()).getPropertyValue(n));
    return isNaN(v) ? d : v;
  } catch (e) {
    return d;
  }
};
const BASE_W: Record<string, number> = {
  cut: 0.3,
  outline: 0.25,
  opening: 0.18,
  mark: 0.13,
  elevation: 0.12,
  grey: 0.06,
  faint: 0.02,
  hair: 0.01,
};
const baseOf = (t: string) => role('--draw-weight-' + t, BASE_W[t]!);

const drawingBox = (p: Props) => {
  const s = +p.scale || 1200,
    R = p.rule === 'a' ? 'A' : 'B';
  const pl = PLOT[s] || PLOT[1200]!,
    gr = D.GROUNDS[pl.ground]!;
  const g = gr.scale / s; /* the plot's size against the sample's own */
  const [bx, by, bw, bh] = BOX,
    vw = bw / g,
    vh = bh / g;
  const rot = p.rotation === '90' ? ` transform="rotate(-90 ${pl.c[0]} ${pl.c[1]})"` : '';
  const plot = `<svg class="draw-drawing-box__plot" x="${bx}" y="${by}" width="${bw}" height="${bh}" viewBox="${f(pl.c[0] - vw / 2)} ${f(pl.c[1] - vh / 2)} ${f(vw)} ${f(vh)}" style="--_g:${f(g)}"><g class="draw-ground"${rot}>${gr.draw()}</g></svg>`;
  const arrow = D.north(
    { form: 'deck', letter: 'false', rotation: p.rotation === '90' ? '0' : '90', theme: p.theme },
    bx + bw - 6.5,
    by + 6.5,
  );
  const k = D.penK(s, R);
  const own = s <= 300;
  const note = own
    ? `<text class="draw-tx draw-drawing-box__note" x="108" y="6">1:${s}</text><text class="draw-tx draw-drawing-box__note" x="108" y="10.6">건물 도면의 펜</text>`
    : `<text class="draw-tx draw-drawing-box__note" x="108" y="6">1:${s} · 규칙 ${R}</text>` +
      `<text class="draw-tx draw-drawing-box__note" x="108" y="10.6">펜 ×${k}${s === D.BASE ? ' (A = B)' : ''}</text>`;
  const ladder = own
    ? PENS.map((t, i) => B.line(`M108 ${f(16 + i * 4.3)}H148`, t)).join('')
    : TIERS.map(([t], i) => D.line(`M108 ${f(16 + i * 4.3)}H148`, t)).join('');
  return `<g ${attrs('drawing-box', p)} data-mark>${plot}<path class="draw-drawing-box__edge" d="${D.rect(bx, by, bw, bh)}"/>${arrow}${note}<g class="draw-drawing-box__ladder">${ladder}</g></g>`;
};

export const frames: Topic = {
  id: 'frames',
  ko: '도면의 틀',
  en: 'Sheet and frame',
  group: 'parts',
  system: 'drawing',
  note: '도면 한 장의 종이, 여백, 도곽선, 표제란, 그리고 도면을 담는 상자와 축척별 펜 굵기',
  items: [
    {
      /* panel preview: 1.5 mm labels reach 11 px at 11 / (3.78 x 1.5) = 1.94; 1.95 */
      zoom: 1.95,
      wide: true,
      id: 'title-block',
      ko: '도곽 표제란',
      en: 'Title block',
      also: ['표제란', '타이틀 블록', '도곽'],
      keywords: [
        '프로젝트 이름과 도면 번호',
        '오른쪽 띠',
        '아래쪽 띠',
        'NOTE',
        'DRAWN BY',
        '사무소 마크 자리',
      ],
      use: '사무소 CAD 도면 한 장에 표제란을 달 때.',
      rules: [
        '세로형은 오른쪽 세로 띠, 가로형은 아래 가로 띠다.',
        'DRAWN BY 칸에는 사무소 이름만 쓴다. 사람 이름은 어느 칸에도 넣지 않는다.',
        '첫 칸에는 사무소 마크를 둔다. 프로젝트에서 다른 마크로 바꿀 수 있다.',
      ],
      diff: { 'sheet-frame': '표제란은 칸과 글자, 도면 틀은 종이 한 장 전체' },
      props: {
        orientation: ['vertical', 'horizontal'],
        part: ['fields', 'head', 'whole'],
        mark: ['office', 'empty'],
        theme: D.THEMES,
      },
      labels: {
        orientation: '띠 방향',
        vertical: '세로형 (오른쪽 띠)',
        horizontal: '가로형 (아래 띠)',
        part: '보이는 부분 (세로형)',
        fields: '아래 칸들',
        head: '마크와 NOTE',
        whole: '띠 전체',
        mark: '마크 칸',
        office: '사무소 마크',
        empty: '비움',
      },
      parts: {
        cell: '칸 선',
        label: '항목 이름',
        value: '값',
        project: '프로젝트 이름',
        note: '주기',
        mark: '사무소 마크',
      },
      tokens: [
        'draw/weight-frame',
        'draw/weight-cell',
        'draw/weight-build-mark',
        'draw/text-tb-label',
        'draw/text-tb-note',
        'draw/text-tb-value',
        'draw/text-tb-project',
        'draw/build-ink',
        'draw/line-faint',
        'draw/paper',
      ],
      render: titleBlock,
    },
    {
      /* panel preview: nothing on a whole sheet is read (fields are grey bars), so the zoom only
         has to show the sheet: 0.25 puts A3 landscape at about 400 x 280 px; larger papers scroll */
      zoom: 0.25,
      wide: true,
      id: 'sheet-frame',
      ko: '도면 틀',
      en: 'Sheet frame',
      also: ['도곽', '도면 테두리', '시트'],
      keywords: ['종이와 여백', '도곽선', '도면 영역', '표제란 띠', 'A3 A2 A1'],
      use: '도면 한 장 전체(종이, 여백, 도곽선, 표제란)를 잡을 때.',
      rules: [
        '왼쪽 철하는 쪽 여백을 더 넓게 둔다.',
        '화면에서 종이를 작게 보이면 도곽선이 사라지므로, 화면용은 1 px보다 가늘어지지 않게 긋는다.',
      ],
      diff: {
        'title-block': '도면 틀은 종이 한 장 전체, 표제란은 그 안의 칸과 글자',
        'drawing-box': '도면 상자는 장표 위에 CAD 출력을 담는 상자',
      },
      props: {
        paper: ['a3', 'a2', 'a1'],
        orientation: ['landscape', 'portrait'],
        medium: ['screen', 'print'],
        theme: D.THEMES,
      },
      labels: {
        paper: '종이',
        a3: 'A3 (420 x 297)',
        a2: 'A2 (594 x 420)',
        a1: 'A1 (841 x 594)',
        orientation: '종이 방향',
        landscape: '가로 (표제란 오른쪽)',
        portrait: '세로 (표제란 아래)',
        screen: '화면 (적어도 1 px)',
        print: '인쇄 (0.191 mm)',
      },
      parts: {
        edge: '종이 가장자리',
        line: '도곽선',
        bar: '글자 자리 (회색 막대)',
        cell: '표제란 칸',
        mark: '사무소 마크',
      },
      tokens: [
        'draw/paper',
        'draw/weight-frame',
        'draw/weight-cell',
        'draw/weight-build-mark',
        'draw/build-ink',
        'draw/build-grey',
        'draw/line-faint',
      ],
      render: sheetFrame,
    },
    {
      /* panel preview: the note text (draw/text-label 3.07 mm) reaches 11 px at 0.95 */
      zoom: 0.95,
      wide: true,
      id: 'drawing-box',
      ko: '도면 상자',
      en: 'Drawing box',
      also: ['CAD 도면 상자', '도면 칸', '플롯 상자'],
      keywords: [
        'CAD 출력을 상자에',
        '축척대로 놓기',
        '펜 굵기 표',
        '흐린 배경 도면',
        '90도 돌리기',
      ],
      use: '장표나 피그마 상자에 CAD 출력을 축척 그대로 넣을 때.',
      rules: [
        '상자 크기는 출력 종이 크기와 같다.',
        '1:1200부터는 펜 굵기를 축척에 따라 정하고, 정한 범위보다 가늘거나 굵게 하지 않는다. 펜 표는 수치에 있다.',
        '1:300과 그보다 큰 건물 도면은 축척이 바뀌어도 같은 펜을 쓴다.',
        '페이지의 주인공이 아닌 도면은 흐린 펜으로 배경처럼 넣는다.',
        'CAD의 +x가 북쪽이면 90도 돌려 북쪽을 위로 둔다.',
      ],
      diff: { 'sheet-frame': '도면 틀은 CAD 도면 한 장, 도면 상자는 장표 위에 그 출력을 담는 칸' },
      props: {
        scale: ['1200', '300', '5000'],
        rule: ['b', 'a'],
        focus: ['bright', 'faint'],
        rotation: ['0', '90'],
        theme: D.THEMES,
      },
      labels: {
        rule: '펜 규칙',
        b: 'B (제곱근, 기본)',
        a: 'A (비례)',
        focus: '보이기',
        bright: '선명 (주인공 도면)',
        faint: '흐림 (배경 도면)',
        rotation: '회전',
        0: '그대로',
        90: '90° (CAD +x 를 위로)',
        1200: '1:1200',
        300: '1:300',
        5000: '1:5000',
      },
      parts: {
        plot: 'CAD 출력',
        edge: '상자 테두리',
        note: '축척과 규칙',
        ladder: '펜 굵기 사다리',
      },
      tokens: [
        'draw/weight-cut',
        'draw/weight-outline',
        'draw/weight-opening',
        'draw/weight-mark',
        'draw/weight-elevation',
        'draw/weight-grey',
        'draw/weight-faint',
        'draw/weight-hair',
        'draw/weight-floor',
        'draw/weight-cap',
        'draw/line-cut',
        'draw/line-faint',
        'draw/text-label',
        'draw/size-north-deck',
        'draw/mark-ink',
        'draw/ink',
      ],
      /* the CAD pen settings per scale: each tier's plotted weight (UI.draw.pen: rule, floor 0.02, cap 0.50) */
      spec: (p: Props) => {
        const s = +p.scale || 1200,
          R = p.rule === 'a' ? 'A' : 'B';
        if (s <= 300)
          return [['축척', `1:${s}`]].concat(
            PENS.map((t) => {
              const { ko, weight } = B.LINES[t]!;
              return [ko, `${role('--draw-weight-build-' + weight, 0.127)} mm`];
            }),
          );
        return [
          ['축척', `1:${s}`],
          ['규칙', R === 'A' ? 'A: 굵기 x 1200/n' : 'B: 굵기 x √(1200/n)'],
          ['배수', `×${D.penK(s, R)}`],
        ].concat(
          TIERS.map(([t, ko]) => {
            const b = baseOf(t),
              w = D.pen(b, s, R),
              raw = Math.round(b * (R === 'A' ? D.BASE / s : Math.sqrt(D.BASE / s)) * 1000) / 1000;
            return [
              `${ko} (${t})`,
              `${w.toFixed(3).replace(/0$/, '')} mm` +
                (w !== raw ? (w > raw ? '  (최소값)' : '  (최대값)') : ''),
            ];
          }),
        );
      },
      render: (p) =>
        D.sheet(
          {
            ground: 'none',
            view: DB_VIEW,
            theme: p.theme,
            scale: +p.scale,
            rule: p.rule === 'a' ? 'A' : 'B',
            label: '장표 위 도면 상자와 펜 굵기',
          },
          drawingBox(p),
        ),
    },
  ],
};
