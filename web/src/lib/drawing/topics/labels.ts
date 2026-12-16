/* Topic: 이름과 글 (Names and text). Registry and drawing; the look is in labels.css.
   Every mark is drawn at paper size in mm on the shared sample (UI.draw.sheet), cropped so that
   text heights in paper mm read at cell size. Lengths a role sets are CSS geometry in labels.css,
   so editing the role in the right panel redraws the mark; positions on the sample are here.
   Names are generic (no project): rooms are 다목적실, 로비, 사무실, 창고. */
import { roleHost } from '../../ui/role-host';
import { UI, type Topic, type Props } from '../../ui/ui';
import '../draw';
import type { SheetOptions } from '../draw';
import { building as B } from '../building';
import { cadMarks as M } from '../cad-marks';
import { checkLeaders, checkShape, place, type Box, type Leader, type Point } from '../rules';

const { attrs } = UI;
const D = UI.draw;
const tx = (cls: string, x: number, y: number, s: string | number, more = '') =>
  `<text class="draw-tx ${cls}" x="${D.f(x)}" y="${D.f(y)}"${more ? ' ' + more : ''}>${s}</text>`;

/* ---------- leader label ----------
   An end on the thing, a line by the office's rule (rules.ts: 45 degrees, then a short shelf), the name at its end, each
   name where the line of its own thing reaches. Here two leaders on the site sample point at the building and the paved
   platform, with a dot since both are surfaces; as an arrow they touch the edges of the same two. */
const THINGS: Record<string, { name: string; dot: Point; edge: Point }[]> = {
  right: [
    { name: '포장면', dot: [118, 39.5], edge: [120, 36] },
    { name: '건물', dot: [122, 46], edge: [124, 42] },
  ],
  left: [
    { name: '포장면', dot: [138, 39.5], edge: [136, 36] },
    { name: '건물', dot: [134, 46], edge: [132, 42] },
  ],
};
/* free paper in the cell: over the platform, on each side of a contour, and on it, over the building */
const FREE: Box[] = [
  [109, 26.6, 38, 4.1],
  [109, 31.8, 38, 3.9],
  [109, 36.4, 38, 4.7],
];
/* the building's four rooms on the site sample (draw.ts) */
const SITE_ROOMS: Point[][] = (
  [
    [70, 42, 94, 78],
    [94, 42, 116, 78],
    [116, 42, 140, 60],
    [116, 60, 140, 78],
  ] as const
).map(([x0, y0, x1, y1]) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]);
const leader = (p: Props) => {
  const left = p.side === 'left';
  const em =
    p.medium === 'deck' ? D.role('--draw-text-label', 3.07) : D.role('--draw-text-note', 2.38);
  const drawn = place(
    THINGS[left ? 'left' : 'right']!.map(({ name, dot, edge }) => ({
      name,
      at: p.end === 'arrow' ? edge : dot,
      side: left ? 'end' : 'start',
      size: B.sizeOf(name, em),
    })),
    { words: FREE, rooms: SITE_ROOMS },
  );
  const bad = checkLeaders(drawn, SITE_ROOMS);
  if (bad.length) throw new Error(bad.join('; '));
  const one = ({ name, points }: Leader) => {
    const [[x, y], [nx, ny]] = [points[0]!, points[1]!];
    const way = (Math.atan2(ny - y, nx - x) * 180) / Math.PI;
    const tip =
      p.end === 'arrow'
        ? `<path class="draw-leader-label__line" d="M1.5 -0.4L0 0L1.5 0.4" transform="translate(${x} ${y}) rotate(${D.f(way)})"/>`
        : `<circle class="draw-leader-label__dot" cx="${x}" cy="${y}"/>`;
    const [ex, ey] = points.at(-1)!;
    return (
      `<path class="draw-leader-label__line" d="${B.pathOf(points, false)}"/>${tip}` +
      tx('draw-leader-label__name', ex, ey, name, left ? 'data-anchor="end"' : '')
    );
  };
  return `<g ${attrs('leader-label', p)} data-mark>${drawn.map(one).join('')}</g>`;
};

/* ---------- room name ----------
   The plan sample at 1:300: rooms A (40-80), B lobby (80-120, entrance in its south wall),
   C (120-160, 30-62), D (120-160, 62-94). Areas follow from the sample at 1:300. */
const ROOMS: { n: number; name: string; area: string; at: [number, number] }[] = [
  { n: 1, name: '다목적실', area: '230 m²', at: [60, 62] },
  { n: 2, name: '로비', area: '230 m²', at: [108, 47] },
  { n: 3, name: '사무실', area: '115 m²', at: [140, 46] },
  { n: 4, name: '창고', area: '115 m²', at: [140, 65.6] },
];
const ROOMS_SITE: { n: number; name: string; area: string; at: [number, number] }[] = [
  { n: 1, name: '다목적실', area: '1,244 m²', at: [82, 60.5] },
  { n: 2, name: '로비', area: '1,140 m²', at: [105, 60.5] },
  { n: 3, name: '사무실', area: '622 m²', at: [128, 56.5] },
  { n: 4, name: '창고', area: '622 m²', at: [128, 64.5] },
];
/* on a building plan a name stands in a box filled with paper, since walls, furniture and axes lie close round it; the
   area under it. The box is as wide as its name, 1.6 at each side, and 11 at least. */
const role = (n: string, d: number) => {
  try {
    return parseFloat(getComputedStyle(roleHost()).getPropertyValue('--draw-' + n)) || d;
  } catch {
    return d;
  }
};
const boxed = (x: number, y: number, name: string, area = '') => {
  const w = D.f(Math.max(name.length * role('text-room', 2.63) * 0.92 + 3.2, 11));
  return (
    `<g transform="translate(${D.f(x)} ${D.f(y)})"><rect class="draw-room-name__box" x="${-w / 2}" width="${w}"/>` +
    tx('draw-room-name__name', 0, 0, name, 'data-anchor="middle"') +
    (area ? tx('draw-room-name__area', 0, 0, area, 'data-anchor="middle"') : '') +
    '</g>'
  );
};
UI.draw.room = (x: number, y: number, name: string, area?: string) =>
  `<g class="draw-room-name" data-mode="inside">${boxed(x, y, name, area)}</g>`;
const room = (p: Props) => {
  const two = p.lines === 'two';
  let body;
  if (p.mode === 'number') {
    /* firm: at 1:600 and smaller a number in the room and the list beside the drawing, so this
       variant is drawn on the site sample at 1:1200 (building (70,42)-(140,78), rooms split at
       x 94 and 116, the east part at y 60); areas follow from that scale */
    const nums = ROOMS_SITE.map((r) =>
      tx('draw-room-name__number', r.at[0], r.at[1], r.n, 'data-anchor="middle"'),
    ).join('');
    const list = ROOMS_SITE.map(
      (r, i) =>
        `<text class="draw-tx draw-room-name__row" x="144" y="56" style="--_i:${i}">${r.n}  ${r.name}${two ? `<tspan class="draw-room-name__row-area">  ${r.area}</tspan>` : ''}</text>`,
    ).join('');
    body = nums + `<g class="draw-room-name__list">${list}</g>`;
  } else {
    body = ROOMS.slice(1, 3)
      .map((r) => boxed(r.at[0], r.at[1], r.name, two ? r.area : ''))
      .join('');
  }
  return `<g ${attrs('room-name', p)} data-mark>${body}</g>`;
};

/* ---------- key ----------
   One block per key, the sample's own roles, so the key reads the drawing it sits beside.
   Rows: swatch kind fill, line, mark or dash. Sizes are the deck's (pt x 0.3528). medium firm, beside a building drawing,
   takes the height and face of its notes. */
const KEY_ROWS: Record<string, { kind: string; role?: string; color?: string; name: string }> = {
  site: { kind: 'fill', role: 'site', name: '대지' },
  edge: { kind: 'dash', name: '대지 경계' },
  building: { kind: 'line', name: '건물' },
  planting: { kind: 'mark', role: 'planting', name: '식재' },
  platform: { kind: 'fill', role: 'platform', name: '포장면' },
  water: { kind: 'fill', role: 'water', name: '수공간' },
};
/** the rows of a building drawing's key: what is taken down, and the triangle beside equipment. Each is drawn as it is
    on the drawing. */
const KEY_BUILDING = {
  removed: { kind: 'removed', name: '철거할 것' },
  use: { kind: 'use', name: '장비, 가구를 쓰는 쪽' },
};
const KEY_SETS: Record<string, string[]> = {
  5: ['site', 'edge', 'building', 'planting', 'water'],
  3: ['edge', 'building', 'planting'],
  6: ['site', 'edge', 'building', 'platform', 'planting', 'water'],
};
const swatch = (r: { kind: string; role?: string; color?: string; name: string }) => {
  if (r.kind === 'fill')
    return `<rect class="draw-key__swatch draw-key__fill" style="--_f:${r.color || `var(--draw-${r.role})`}"/>`;
  if (r.kind === 'mark')
    return `<circle class="draw-key__mark" style="--_f:${r.color || `var(--draw-${r.role})`}"/>`;
  if (r.kind === 'removed') return `<g class="draw-key__own">${B.line('M0 0H7.06', 'removed')}</g>`;
  if (r.kind === 'use') return `<g class="draw-key__own">${M.useSide(2.6, 0, 90)}</g>`;
  /* line and dash: a unit line stretched to the swatch width (labels.css) */
  return `<g class="draw-key__run"><path class="draw-key__${r.kind}" d="M0 0H1"/></g>`;
};
/* list: optional rows { kind, role | color, name } of a page's own key; without it the sample set p.rows */
const key = (
  p: Props,
  x: number,
  y: number,
  list?: { kind: string; role?: string; color?: string; name: string }[],
) => {
  const rows = (list || (KEY_SETS[p.rows] || KEY_SETS[5]!).map((k) => KEY_ROWS[k]!))
    .map((r, i) => {
      return `<g class="draw-key__row" data-kind="${r.kind}" style="--_i:${(i % 3) + 1};--_c:${Math.floor(i / 3)}">${swatch(r)}<text class="draw-tx draw-key__text">${r.name}</text></g>`;
    })
    .join('');
  return `<g ${attrs('key', p)} data-mark transform="translate(${x} ${y})"><text class="draw-tx draw-key__head" data-w="bold">범례</text>${rows}</g>`;
};

/* ---------- caption ----------
   A cropped picture of the site sample, then label-size text, its top caption-gap below the
   picture, starting at the picture's left edge. */
const PIC = { x: 4, y: 2, w: 56, h: 17 };
const caption = (p: Props) => {
  const pic = `<svg class="draw-caption__pic" x="${PIC.x}" y="${PIC.y}" width="${PIC.w}" height="${PIC.h}" viewBox="62 30 100 30.4" preserveAspectRatio="xMidYMid slice" style="--_k:1"><g class="draw-ground" aria-hidden="true">${D.GROUNDS.site!.draw()}</g></svg>`;
  const y = PIC.y + PIC.h;
  const lines =
    tx('draw-caption__text', PIC.x, y, '대지와 건물 배치, 1:1200') +
    (p.lines === 'two'
      ? tx(
          'draw-caption__text',
          PIC.x,
          y,
          '점선은 대지 경계, 가운데 사각형이 건물',
          'data-line="2"',
        )
      : '');
  return `<g ${attrs('caption', p)} data-mark>${pic}${lines}</g>`;
};

/* ---------- view title ----------
   deck: above the drawing at the row edge, the name with the scale small after it.
   firm: lower right; a line, the name above it, the number to its left, SCALE : 1/n
   below it. The firm form allows no graphic scale beside it. */
const title = (p: Props, x = 112, y = 113, no = '1', name = '1층 평면도') => {
  const s = p['scale-text'] === 'true';
  if (p.form === 'firm') {
    return (
      `<g ${attrs('view-title', p)} data-mark transform="translate(${x} ${y})">` +
      `<path class="draw-view-title__line" d="M0 0H${D.role(p.size === 'detail' ? '--draw-size-title-line-detail' : '--draw-size-title-line', p.size === 'detail' ? 44 : 52)}"/>` +
      tx('draw-view-title__name', 0, 0, name) +
      tx('draw-view-title__number', 0, 0, no, 'data-anchor="end"') +
      (s ? tx('draw-view-title__scale', 0, 0, `SCALE : 1/${p.scale}`) : '') +
      '</g>'
    );
  }
  return (
    `<g ${attrs('view-title', p)} data-mark>` +
    tx(
      'draw-view-title__name',
      42,
      26,
      `1층 평면도${s ? `<tspan class="draw-view-title__scale" dx="2">1:${p.scale}</tspan>` : ''}`,
    ) +
    '</g>'
  );
};

UI.draw.title = title;

export const labels: Topic = {
  id: 'labels',
  ko: '이름과 글',
  en: 'Names and text',
  group: 'parts',
  system: 'drawing',
  note: '도면 위의 이름, 범례, 캡션, 도면 제목: 글자 높이는 종이 위 mm',
  items: [
    {
      zoom: 2,
      wide: true,
      id: 'leader-label',
      ko: '지시선 이름',
      en: 'Leader label',
      also: ['지시선', '인출선', '리더'],
      keywords: [
        '점과 선으로 가리키는 이름',
        '도면 속 물건 이름',
        '45도로 꺾인 선',
        '상자 없는 이름',
      ],
      use: '도면 안에 이름을 넣을 자리가 없을 때 선을 끌어내 이름을 달 때.',
      rules: [
        '가리키는 것에서 곧은 45도 선을 긋고, 이름 옆에서 3mm쯤 가로로 끝낸다. 꺾는 곳은 많아야 한 번이다.',
        '이름이 바로 옆에 있으면 꺾지 않은 가로 선 하나로 잇는다.',
        '지시선은 다른 지시선이나 다른 방을 가로지르지 않는다.',
        '점은 면과 공간을, 화살표는 모서리와 선을 가리킨다.',
        '이름은 가리키는 것 가까이 둔다. 줄을 맞추는 것보다 짧은 지시선이 먼저다.',
        '상자나 흰 테두리는 두지 않는다.',
      ],
      diff: { 'room-name': '실명은 방 안에 바로 쓰고, 지시선 이름은 밖으로 끌어낸다' },
      props: {
        end: ['dot', 'arrow'],
        side: ['right', 'left'],
        medium: ['firm', 'deck'],
        theme: D.THEMES,
      },
      labels: {
        end: '끝',
        dot: '점 (면)',
        arrow: '화살표 (모서리)',
        side: '이름 쪽',
        right: '오른쪽',
        left: '왼쪽',
        firm: '사무소 CAD',
        deck: '장표',
      },
      parts: { line: '지시선', dot: '끝 점', name: '이름' },
      tokens: [
        'draw/size-leader-line',
        'draw/size-leader-dot',
        'draw/size-note-dot',
        'draw/size-deck-k',
        'draw/text-note',
        'draw/text-label',
        'draw/mark-ink',
        'draw/build-ink',
        'draw/ink',
        'draw/paper',
      ],
      render: (p) =>
        D.sheet(
          {
            ground: 'site',
            view: [108, 26, 40, 23],
            theme: p.theme,
            label: '배치도의 지시선 이름',
          },
          leader(p),
        ),
    },
    {
      zoom: 2,
      wide: true,
      id: 'room-name',
      ko: '실명',
      en: 'Room name',
      also: ['방 이름', '실 이름', '실 번호'],
      keywords: ['방 안에 쓰는 이름', '면적 둘째 줄', '번호와 목록', '평면도 글자'],
      use: '평면도에 방 이름을 쓸 때.',
      rules: [
        '건물 평면도에서는 방 한가운데의 네모 칸에 실명을 쓰고, 필요하면 칸 아래에 면적을 쓴다.',
        '1:600보다 작게 줄인 도면에서는 방에 번호만 쓰고 도면 옆에 번호와 이름 목록을 둔다.',
      ],
      diff: { 'leader-label': '지시선 이름은 방이 좁을 때 밖으로 끌어낸다' },
      props: { mode: ['inside', 'number'], lines: ['one', 'two'], theme: D.THEMES },
      labels: {
        mode: '쓰는 방식',
        inside: '방 안에 이름',
        number: '번호와 목록',
        lines: '줄 수',
        one: '이름만',
        two: '이름과 면적',
      },
      parts: { box: '네모 칸', name: '실명', area: '면적', number: '실 번호', list: '번호 목록' },
      tokens: [
        'draw/text-room',
        'draw/text-room-number',
        'draw/text-dim',
        'draw/size-room-box',
        'draw/weight-build-mark',
        'draw/build-ink',
        'draw/paper',
        'draw/ink',
        'draw/line-secondary',
      ],
      render: (p) =>
        p.mode === 'number'
          ? D.sheet(
              {
                ground: 'site',
                view: [76, 44, 86, 32],
                at: [124, 60],
                theme: p.theme,
                label: '1:1200 배치도의 실 번호와 목록',
              } as SheetOptions,
              room(p),
            )
          : D.sheet(
              { ground: 'plan', view: [96, 34, 52, 26], theme: p.theme, label: '평면도의 실명' },
              room(p),
            ),
    },
    {
      zoom: 1,
      wide: true,
      id: 'key',
      ko: '범례',
      en: 'Key',
      also: ['레전드', '도면 범례', '지도 범례'],
      keywords: ['색 칩과 이름', '선 종류 설명', '점선은 대지 경계', '도면 옆 설명 상자'],
      use: '도면에 쓴 색, 선, 기호가 무엇인지 알려 줄 때.',
      rules: [
        '범례 하나는 한 덩어리로 둔다.',
        '도면의 범례와 그래프의 범례를 섞지 않는다.',
        '도면에 실제로 쓴 것만 넣는다.',
      ],
      props: { rows: ['3', '5', '6'], theme: D.THEMES },
      labels: { rows: '줄 수', 5: '5줄 (면, 점선, 선, 기호)', 3: '3줄', 6: '6줄 (포장면 포함)' },
      parts: { head: '제목', swatch: '색 칩', mark: '기호 칩', run: '선 칩', text: '이름' },
      tokens: [
        'draw/size-swatch-w',
        'draw/size-swatch-h',
        'draw/size-key-pitch',
        'draw/size-key-gap',
        'draw/text-label',
        'draw/site',
        'draw/platform',
        'draw/planting',
        'draw/water',
        'draw/site-edge',
        'draw/dash-site-w',
        'draw/dash-site-on',
        'draw/dash-site-off',
        'draw/line-cut',
        'draw/weight-cut',
        'draw/line-faint',
        'draw/ink',
      ],
      render: (p) =>
        D.sheet(
          {
            ground: 'none',
            view: [-14, 50, 90, 45],
            at: [22, 64],
            theme: p.theme,
            label: '배치도 옆 범례',
          } as SheetOptions,
          key(p, -11, 55),
        ),
    },
    {
      zoom: 1,
      id: 'caption',
      ko: '캡션',
      en: 'Caption',
      also: ['그림 설명', '사진 설명'],
      keywords: ['그림 아래 글', '왼쪽 맞춤 설명', '이름표 크기 글자'],
      use: '그림이나 도면 아래에 무엇인지 적을 때.',
      rules: ['그림 아래 가장자리에서 조금 띄우고, 그림 왼쪽 끝에 맞춘다.'],
      diff: { 'view-title': '도면 제목은 도면 이름과 축척, 캡션은 그림에 대한 설명' },
      props: { lines: ['one', 'two'], theme: D.THEMES },
      labels: { lines: '줄 수', one: '한 줄', two: '두 줄' },
      parts: { pic: '그림', text: '캡션 글' },
      tokens: ['draw/text-label', 'draw/size-caption-gap', 'draw/ink', 'draw/paper'],
      render: (p) =>
        D.sheet(
          { ground: 'none', view: [0, 0, 64, 32], theme: p.theme, label: '그림과 캡션' },
          caption(p),
        ),
    },
    {
      zoom: 2,
      wide: true,
      id: 'view-title',
      ko: '도면 제목',
      en: 'View title',
      also: ['도면명', '도면 이름', '타이틀'],
      keywords: ['도면 이름과 축척', '도면 번호', '오른쪽 아래 제목', 'SCALE 글자'],
      use: '도면마다 이름과 축척을 달 때.',
      rules: [
        '장표에서는 도면 위 가장자리에 이름과 작은 축척 글자를 쓴다.',
        '사무소 CAD 도면에서는 오른쪽 아래 선 위에 이름, 왼쪽에 번호, 아래에 SCALE : 1/n을 쓴다. 이때 축척 막대는 두지 않는다.',
      ],
      diff: { caption: '캡션은 그림 설명, 도면 제목은 이름과 축척' },
      props: {
        form: ['deck', 'firm'],
        size: ['sheet', 'detail'],
        scale: ['300', '100', '20', '1200'],
        'scale-text': ['true', 'false'],
        theme: D.THEMES,
      },
      labels: {
        form: '형식',
        deck: '장표 (도면 위)',
        firm: '사무소 CAD (오른쪽 아래)',
        size: '크기 (사무소 CAD)',
        sheet: '한 장에 하나',
        detail: '여러 상세 중 하나',
        20: '1:20',
        'scale-text': '축척 글자',
        true: '있음',
        false: '없음',
        1200: '1:1200',
        300: '1:300',
        100: '1:100',
      },
      parts: { name: '도면 이름', number: '도면 번호', line: '제목 선', scale: '축척 글자' },
      tokens: [
        'draw/text-title',
        'draw/text-number',
        'draw/text-title-detail',
        'draw/text-number-detail',
        'draw/text-scale',
        'draw/text-title-deck',
        'draw/text-scale-deck',
        'draw/size-title-line',
        'draw/size-title-line-detail',
        'draw/weight-build-mark',
        'draw/build-ink',
        'draw/ink',
      ],
      render: (p) =>
        p.form === 'firm'
          ? D.sheet(
              {
                ground: 'none',
                view: [102, 94, 66, 29],
                theme: p.theme,
                scale: p.scale,
                label: '평면도 오른쪽 아래의 도면 제목',
              },
              title(p),
            )
          : D.sheet(
              {
                ground: 'none',
                view: [34, 14, 64, 32],
                at: [66, 28],
                theme: p.theme,
                scale: p.scale,
                label: '평면도 위의 도면 제목',
              } as SheetOptions,
              title(p),
            ),
    },
  ],
};

/* for pages outside the catalogue (the layout helpers): the key, and one leader (its points by the rule of rules.ts, a
   dot at [x, y] or none) drawn with the leader label's own classes; p.medium firm or deck as in the item */
UI.draw.key = key;
UI.draw.keyRows = KEY_BUILDING;
UI.draw.leader = (p: Props, points: Point[], dot?: Point | null) => {
  const bad = checkShape(points);
  if (bad.length) throw new Error('leader: ' + bad.join('; '));
  return (
    `<g ${attrs('leader-label', p)} data-mark><path class="draw-leader-label__line" d="${B.pathOf(points, false)}"/>` +
    (dot
      ? `<circle class="draw-leader-label__dot" cx="${D.f(dot[0])}" cy="${D.f(dot[1])}"/>`
      : '') +
    '</g>'
  );
};
