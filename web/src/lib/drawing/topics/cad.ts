/* Topic: CAD 표시 (CAD marks). Registry and drawing; the look is in cad.css, the marks themselves are functions of
   ../cad-marks.ts. Same pattern as orient.ts: a mark function returns a <g ${attrs(id, p)} data-mark> on the shared
   sample (UI.draw.sheet), and geometry a role or local sets (tick, circle size, text offsets) is CSS, so editing it
   redraws the mark. The plan and section samples are 1:300: one paper mm is 300 mm in the building. Where the shapes
   and sizes come from: docs/drawing.md, "Building scales". */
import { UI, type Topic, type Props } from '../../ui/ui';
import '../draw';
import { cadMarks as M } from '../cad-marks';
import { chain, checkChain, stepAt } from '../rules';

const { attrs } = UI;
const D = UI.draw;
const f = D.f;

/* ---------- dimension ----------
   Along the plan's south wall (outer face y 94, inner face y 93.33). Single: axis 80 to axis 120. Chain: the axes and
   the entrance jambs, 40-80-96-104-120-160, under it the whole length. The entrance (the
   third figure) is a clear width. Outer: below the wall; inner: inside it. */
const DIM: Record<string, { line: number; from: number; past: number; total: number }> = {
  outer: { line: 99, from: 95, past: 0.8, total: 103 },
  inner: { line: 89, from: 92.33, past: -0.8, total: 85 },
};
const dimension = (p: Props) => {
  const o = DIM[p.side] ?? DIM.outer!;
  const run = (at: number[], line: number, clears: number[] = []) => {
    const c = chain(
      at.map((x) => x * 300),
      stepAt(300),
      clears,
    );
    const bad = checkChain({ ...c, scale: 300 });
    if (bad.length) throw new Error(bad.join('; '));
    return M.dimension(at, { line, from: o.from, past: o.past, values: c.values });
  };
  return (
    `<g ${attrs('dimension', p)} data-mark>` +
    (p.kind === 'chain'
      ? run([40, 80, 96, 104, 120, 160], o.line, [2]) + run([40, 160], o.total)
      : run([80, 120], o.line)) +
    '</g>'
  );
};

/* ---------- level mark ----------
   Section: on the floor lines of the sample (ground 70, 56, 42, roof 28, 14 mm apart = 4200 at 1:300), the second floor
   as the mark and the third as its context. Plan: in a room, the finished level over the structural one; the 150
   between them is an example. */
const level = (p: Props) =>
  p.view === 'plan'
    ? `<g ${attrs('level-mark', p)} data-mark>${M.planLevel(54, 80, 0, -150)}</g>`
    : `<g ${attrs('level-mark', p, 'draw-level-mark__context')}>${M.level(168, 42, '3F', 8400)}</g>` +
      `<g ${attrs('level-mark', p)} data-mark>${M.level(168, 56, '2F', 4200)}</g>`;

/* ---------- grid bubble ----------
   A circle at each end of a grid axis, the axis ending on the circle. The plan's axes: x 40, 80, 120, 160 (from y 18 to
   106) and y 30, 62, 94 (from x 28 to 172). Y axes count from the bottom. Both: a bubble at both ends of each axis;
   one: only the top and left ends. */
const grid = (p: Props) => {
  const both = p.side !== 'one',
    letter = p.label === 'letter';
  const xs = [40, 80, 120, 160],
    ys = [94, 62, 30];
  const xl = (i: number) => (letter ? String(i + 1) : 'X' + (i + 1));
  const yl = (i: number) => (letter ? 'ABC'[i]! : 'Y' + (i + 1));
  const b = (x: number, y: number, end: string, s: string) =>
    `<g class="draw-grid-bubble__one" data-end="${end}" transform="translate(${x} ${y})"><g class="draw-grid-bubble__at">${M.bubble(0, 0, s)}</g></g>`;
  /* every bubble is the mark; the cell's view takes in the whole grid */
  let all = xs
    .map((x, i) => b(x, 18, 'top', xl(i)) + (both ? b(x, 106, 'bottom', xl(i)) : ''))
    .join('');
  all += ys
    .map((y, i) => b(28, y, 'left', yl(i)) + (both ? b(172, y, 'right', yl(i)) : ''))
    .join('');
  return `<g ${attrs('grid-bubble', p)} data-mark>${all}</g>`;
};

/* ---------- section mark ----------
   The cut the section sample is taken on, at y 46: a mark at each end, its corner toward the side one looks at and a
   short piece of the cut line toward the building. */
const section = (p: Props) => {
  const top = p.label === 'letter' ? 'A' : '1';
  const end = (x: number, cut: 1 | -1) =>
    M.sectionMark(x, 46, top, '301', { look: p.direction, cut });
  return `<g ${attrs('section-mark', p)} data-mark>${end(24, 1)}${end(176, -1)}</g>`;
};

/* ---------- callout ----------
   A dashed circle round the detail (the door by axis X2), a level leader to a split circle: the detail number over the
   sheet it is drawn on. */
const CALL: { at: [number, number]; r: number; gap: number } = { at: [83, 59], r: 4.5, gap: 14 };
const callout = (p: Props) => {
  const top = p.label === 'letter' ? 'A' : '1';
  const k = p.side === 'left' ? -1 : 1;
  const [cx, cy] = CALL.at,
    bx = cx + k * CALL.gap;
  return (
    `<g ${attrs('callout', p)} data-mark>` +
    `<circle class="draw-callout__area" cx="${cx}" cy="${cy}" r="${CALL.r}"/>` +
    `<path class="draw-callout__leader" d="M${cx + k * CALL.r} ${cy}H${bx}"/>` +
    `<g class="draw-callout__bubble" transform="translate(${bx} ${cy})">${M.split(top, '501')}</g></g>`
  );
};

/* ---------- hatch ----------
   Earth in plan on a site drawing: 45 degree lines 1.5 mm apart with an outline. What a cut shows is the item material.
   fixed paper: the spacing is paper mm at any scale. fixed model: it is a length in the building, taken as true at
   1:100 (reference scale inferred), so at the sample's 1:300 the lines are three times as close. */
let seq = 0;
const hatch = (p: Props) => {
  const id = 'cad-hatch-' + ++seq;
  const s = f(1.5 * (p.fixed === 'model' ? 100 / 300 : 1));
  const pat =
    `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${s}" height="${s}" patternTransform="rotate(45)">` +
    `<path class="draw-hatch__stroke" d="M${f(s / 2)} 0V${s}"/></pattern>`;
  return (
    `<g ${attrs('hatch', p, 'draw-hatch__context')}><defs>${pat}</defs></g><g ${attrs('hatch', p)} data-mark>` +
    `<rect class="draw-hatch__area" x="84" y="22" width="32" height="8" style="fill:url(#${id})"/>` +
    '<rect class="draw-hatch__outline" x="84" y="22" width="32" height="8"/></g>'
  );
};

const FIRM_RULE = '사무소의 납품 도면에 쓰인 모양을 따랐다.';

export const cad: Topic = {
  id: 'cad',
  ko: 'CAD 표시',
  en: 'CAD marks',
  group: 'parts',
  system: 'drawing',
  note: '평면도와 단면도에 쓰는 치수, 레벨, 축번호, 단면과 상세 기호, 해치',
  items: [
    {
      zoom: 2.1,
      wide: true,
      id: 'dimension',
      ko: '치수선',
      en: 'Dimension line',
      also: ['치수', '디멘션', '연속 치수'],
      keywords: ['두 점 사이 길이', '사선 눈금', '쉼표 없는 숫자', '전체 치수', '축 사이 거리'],
      use: '평면도와 단면도에서 두 점 사이의 실제 길이를 적을 때.',
      rules: [
        '길이는 mm로, 쉼표 없이 쓴다.',
        '10 mm 단위로 적고, 나눈 치수의 합은 전체 치수와 같다. 상세도(1/20부터)는 실제 mm를 쓴다.',
        '유효폭(실제로 지나가는 폭)은 10 mm 단위로 내려 적는다. 줄인 만큼은 옆 벽의 치수에 더한다.',
        '법으로 정한 최솟값은 올려 적지 않는다.',
      ],
      props: {
        kind: ['single', 'chain'],
        side: ['outer', 'inner'],
        theme: D.THEMES,
      },
      labels: {
        kind: '종류',
        single: '한 구간',
        chain: '나눈 치수와 전체',
        side: '위치',
        outer: '건물 밖',
        inner: '건물 안',
      },
      parts: { line: '치수선', ext: '보조선', tick: '사선 눈금', text: '치수 글자' },
      tokens: [
        'draw/text-dim',
        'draw/size-dim-tick',
        'draw/size-dim-gap',
        'draw/weight-build-dim',
        'draw/weight-build-part',
        'draw/weight-floor',
        'draw/build-ink',
      ],
      render: (p) =>
        D.sheet(
          {
            ground: 'plan',
            view: p.kind === 'chain' ? [34, 82, 132, 25] : [72, 82, 56, 25],
            theme: p.theme,
            label: '평면도 남쪽 벽의 치수선',
          },
          dimension(p),
        ),
    },
    {
      zoom: 2,
      id: 'level-mark',
      ko: '레벨 표시',
      en: 'Level mark',
      also: ['레벨', 'FL 표시', '높이 표시'],
      keywords: ['바닥 높이', '삼각형과 층 이름', 'FL 과 SL', '층 높이', '나눈 원'],
      use: '바닥 높이를 적을 때.',
      rules: [
        '단면도와 입면도에서는 바닥선에 채운 삼각형을 얹고, 선 위에 층 이름, 아래에 높이를 쓴다.',
        '평면도에서는 네 쪽으로 나눈 원 옆에 FL을 위, SL을 아래에 쓴다.',
        'FL은 마감 바닥, SL은 구조체(슬래브) 윗면이다.',
        '높이는 10 mm 단위로 적는다. 상세도(1/20부터)는 실제 mm를 쓴다.',
      ],
      props: { view: ['section', 'plan'], theme: D.THEMES },
      labels: {
        view: '도면',
        section: '단면도',
        plan: '평면도',
      },
      parts: {
        tri: '삼각형, 나눈 원의 채움',
        line: '레벨 선',
        ring: '원',
        cross: '세로선',
        name: '층 이름, FL',
        height: '높이, SL',
      },
      tokens: ['draw/text-level', 'draw/weight-build-mark', 'draw/weight-floor', 'draw/build-ink'],
      render: (p) =>
        p.view === 'plan'
          ? D.sheet(
              {
                ground: 'plan',
                view: [44, 73, 30, 14],
                theme: p.theme,
                label: '평면도의 레벨 표시',
              },
              level(p),
            )
          : D.sheet(
              {
                ground: 'section',
                view: [148, 36, 44, 26],
                theme: p.theme,
                label: '단면도의 레벨 표시',
              },
              level(p),
            ),
    },
    {
      zoom: 1.5,
      wide: true,
      firm: true,
      id: 'grid-bubble',
      ko: '축번호',
      en: 'Grid bubble',
      also: ['그리드 번호', '통리 번호', '축선 번호'],
      keywords: ['축선 끝의 원', 'X1 Y1', '1 2 3 과 A B C', '기둥 줄 번호'],
      use: '평면도의 축선 끝에 축 이름을 달 때.',
      rules: [
        '가로 방향 축은 X1, X2 (또는 1, 2), 세로 방향 축은 아래부터 Y1, Y2 (또는 A, B)다.',
        FIRM_RULE,
      ],
      props: { label: ['number', 'letter'], side: ['both', 'one'], theme: D.THEMES },
      labels: {
        label: '이름 방식',
        number: 'X1·Y1',
        letter: '1·2 와 A·B',
        side: '붙이는 끝',
        both: '양 끝',
        one: '위와 왼쪽만',
      },
      parts: { ring: '원', label: '축 이름' },
      tokens: [
        'draw/size-grid-bubble',
        'draw/text-grid',
        'draw/weight-build-mark',
        'draw/weight-floor',
        'draw/build-ink',
        'draw/paper',
      ],
      render: (p) =>
        D.sheet(
          {
            ground: 'plan',
            view: [22, 12, 156, 100],
            theme: p.theme,
            label: '평면도 축선 끝의 축번호',
          },
          grid(p),
        ),
    },
    {
      zoom: 1.5,
      wide: true,
      firm: true,
      id: 'section-mark',
      ko: '단면 표시',
      en: 'Section mark',
      also: ['단면 기호', '절단선', '섹션 마크'],
      keywords: ['자르는 선', '보는 쪽 검은 모서리', '단면 번호와 도면 번호', '평면도 위 기호'],
      use: '평면도에서 단면도를 자른 자리와 보는 방향을 알려 줄 때.',
      rules: [
        '자르는 선 양 끝 원의 위에 단면 번호, 아래에 그 단면이 그려진 도면 번호를 쓴다.',
        '검은 모서리가 보는 쪽을 가리킨다. 자르는 선은 양 끝에만 짧게 긋는다.',
        FIRM_RULE,
      ],
      diff: { callout: '단면 표시는 자른 자리, 상세 표시는 확대해 그린 부분을 가리킨다' },
      props: { direction: ['up', 'down'], label: ['number', 'letter'], theme: D.THEMES },
      labels: {
        direction: '보는 방향',
        up: '위쪽',
        down: '아래쪽',
        label: '단면 이름',
        number: '숫자 (1)',
        letter: '글자 (A)',
      },
      parts: {
        cut: '자르는 선',
        ring: '원',
        split: '가름선',
        top: '단면 번호',
        ref: '도면 번호',
        pointer: '보는 쪽 모서리',
      },
      tokens: [
        'draw/size-section',
        'draw/text-section',
        'draw/text-section-sheet',
        'draw/weight-build-mark',
        'draw/weight-build-part',
        'draw/weight-floor',
        'draw/build-ink',
        'draw/paper',
      ],
      render: (p) =>
        D.sheet(
          { ground: 'plan', view: [14, 38, 172, 16], theme: p.theme, label: '평면도의 단면 표시' },
          section(p),
        ),
    },
    {
      zoom: 2,
      firm: true,
      id: 'callout',
      ko: '상세 표시',
      en: 'Callout',
      also: ['상세 기호', '디테일 마크', '확대 표시'],
      keywords: ['점선 원으로 둘러싼 부분', '상세 번호', '도면 번호', '확대 도면 찾기'],
      use: '도면의 한 부분을 다른 도면에서 크게 그렸음을 알릴 때.',
      rules: [
        '그 부분을 점선 원으로 두르고, 지시선 끝 원에 상세 번호와 도면 번호를 쓴다.',
        FIRM_RULE,
      ],
      diff: { 'section-mark': '상세 표시는 확대한 부분, 단면 표시는 자른 자리를 가리킨다' },
      props: { side: ['right', 'left'], label: ['number', 'letter'], theme: D.THEMES },
      labels: {
        side: '원 위치',
        right: '오른쪽',
        left: '왼쪽',
        label: '상세 이름',
        number: '숫자 (1)',
        letter: '글자 (A)',
      },
      parts: {
        area: '상세 범위 (점선 원)',
        leader: '지시선',
        ring: '원',
        split: '가름선',
        top: '상세 번호',
        ref: '도면 번호',
      },
      tokens: [
        'draw/size-section',
        'draw/text-section',
        'draw/text-section-sheet',
        'draw/weight-build-mark',
        'draw/weight-floor',
        'draw/build-ink',
        'draw/paper',
      ],
      render: (p) =>
        D.sheet(
          {
            ground: 'plan',
            view: p.side === 'left' ? [62, 50, 30, 18] : [74, 50, 30, 18],
            theme: p.theme,
            label: '평면도의 상세 표시',
          },
          callout(p),
        ),
    },
    {
      zoom: 2,
      id: 'hatch',
      ko: '해치',
      en: 'Hatch',
      also: ['해칭', '빗금', '패턴 채움'],
      keywords: ['빗금 채움', '흙 표시', '평면의 흙', '배치도'],
      use: '배치도와 평면도에서 흙을 빗금으로 채울 때.',
      rules: [
        '흐린 펜으로 그린다.',
        '잘린 재료와 단면의 흙은 재료 무늬로 그린다.',
        '종이 고정이면 어느 축척에서도 간격이 종이 위에서 같다.',
      ],
      props: {
        fixed: ['paper', 'model'],
        theme: D.THEMES,
      },
      labels: {
        fixed: '간격 기준',
        paper: '종이에 고정',
        model: '도면 축척 따라',
      },
      parts: {
        area: '무늬 채움',
        stroke: '빗금',
        outline: '테두리',
      },
      tokens: [
        'draw/line-secondary',
        'draw/line-faint',
        'draw/weight-hatch',
        'draw/weight-hatch-edge',
        'draw/weight-floor',
      ],
      render: (p) =>
        D.sheet(
          {
            ground: 'plan',
            view: [80, 16, 40, 18],
            theme: p.theme,
            label: '평면도 북쪽 벽 옆의 흙 해치',
          },
          hatch(p),
        ),
    },
  ],
};
