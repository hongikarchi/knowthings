/* Topic: 방향과 축척 (Orientation and scale). Registry and drawing; the look is in orient.css.
   Marks are drawn at paper size in mm (one SVG unit = one mm) on the shared sample (UI.draw.sheet).
   Every item has a "theme" property: the drawing theme it is shown in (paper, deck-dark, cad).

   Pattern for a drawing item (copy it):
     - a mark function returns a <g ${attrs(id, p)} data-mark> at a given paper position;
     - render(p) puts it on UI.draw.sheet({ ground, view, theme: p.theme }, mark) so the cell and the
       right panel show it on the neutral sample drawing;
     - tokens lists the draw/* roles it reads, so the right panel can edit them in place. */
import { roleHost } from '../../ui/role-host';
import { UI, type Topic, type Props } from '../../ui/ui';
import '../draw';

const { attrs } = UI;
const D = UI.draw;

/* north arrow: one shape for every drawing (issue #318), the office's CAD mark: a circle with two diameters, the
   half to the north heavy, N above when asked. The form gives only its size: the deck circle (6.0) or the CAD
   circle (11.2), roles draw/size-north-deck and draw/size-north-firm. Letter, rotation and theme are properties. */
const north = (p: Props, x: number, y: number) => {
  const shape =
    '<g class="draw-north-arrow__block"><circle r="6"/><path d="M0 6V-6M-6 0H6"/><path class="draw-north-arrow__head" d="M-0.375 -6H0.375V0H-0.375Z"/></g>';
  const letter =
    p.letter === 'true'
      ? '<text class="draw-tx draw-north-arrow__n" data-anchor="middle" x="0" y="0">N</text>'
      : '';
  return `<g ${attrs('north-arrow', p)} data-mark transform="translate(${x} ${y}) rotate(${+p.rotation || 0})">${shape}${letter}</g>`;
};

export const orient: Topic = {
  id: 'orient',
  ko: '방향과 축척',
  en: 'Orientation and scale',
  group: 'parts',
  system: 'drawing',
  note: '도면이 어느 쪽을 향하고 얼마나 줄였는지 알려 주는 표시',
  items: [
    {
      zoom: 1.5,
      id: 'north-arrow',
      ko: '방위표',
      en: 'North arrow',
      also: ['방위', '북쪽 표시', '노스 마크'],
      keywords: ['북쪽이 어디인지', '원 안에 십자', 'N 글자', '도면 방향'],
      use: '평면도와 배치도에서 북쪽을 알려 줄 때.',
      rules: [
        '축척 막대 왼쪽에 둔다.',
        '단면도와, 장표에서 북쪽이 위인 키맵에는 두지 않는다.',
        '사무소 CAD 도면의 키맵에는 언제나 둔다.',
      ],
      diff: { 'scale-bar': '방향을, 축척 막대는 크기를 알려 준다' },
      props: {
        form: ['deck', 'firm'],
        letter: ['false', 'true'],
        rotation: ['0', '330', '15', '90'],
        theme: D.THEMES,
      },
      labels: {
        form: '모양',
        letter: 'N 글자',
        rotation: '회전',
        deck: '장표 크기',
        firm: 'CAD 도면 크기',
        0: '0°',
        330: '-30°',
        15: '15°',
        90: '90°',
      },
      parts: { block: '원과 두 지름', head: '굵은 북쪽 반지름', n: 'N 글자' },
      tokens: [
        'draw/size-north-deck',
        'draw/size-north-firm',
        'draw/size-bar-line',
        'draw/weight-build-thin',
        'draw/text-north',
        'draw/text-mark',
        'draw/build-ink',
      ],
      render: (p) =>
        D.sheet(
          { ground: 'none', view: [150, 108, 48, 28], theme: p.theme, label: '방위표' },
          north(p, 174, 123),
        ),
    },
    {
      zoom: 2,
      wide: true,
      id: 'scale-bar',
      ko: '축척 막대',
      en: 'Scale bar',
      also: ['스케일 바', '막대 축척', '그래픽 축척'],
      keywords: ['몇 미터인지', '0 과 길이', '양 끝 눈금', '도면 크기 가늠'],
      use: '장표와 웹에 올리는 도면에서 크기를 가늠하게 할 때.',
      rules: [
        '0과 길이(m)만 쓴다. 비율 글자와 중간 눈금은 넣지 않는다.',
        '길이는 축척에 맞춰 딱 떨어지는 값으로 정한다.',
        'CAD 도면에는 그리지 않는다. CAD 도면은 도면 제목 아래 SCALE : 1/n 글자로 축척을 적는다.',
      ],
      diff: {
        'north-arrow': '크기를, 방위표는 방향을 알려 준다',
        'north-scale-pair': '막대 하나만, 세트는 방위표와 함께 모서리에 둔다',
      },
      props: {
        scale: ['1200', '5000', '2000', '300'],
        medium: ['deck', 'web', 'cad-sheet'],
        theme: D.THEMES,
      },
      labels: {
        1200: '1:1200',
        5000: '1:5000',
        2000: '1:2000',
        300: '1:300',
        'cad-sheet': 'CAD 도면 (막대 없음)',
      },
      parts: {
        line: '막대 선',
        tick: '끝 눈금',
        figure: '0 과 길이 글자',
        ratio: '축척 글자 (CAD)',
      },
      tokens: [
        'draw/size-bar-line',
        'draw/size-bar-tick',
        'draw/size-bar-min',
        'draw/size-bar-max',
        'draw/text-bar',
        'draw/text-scale',
        'draw/size-north-deck',
        'draw/mark-ink',
        'draw/ink',
      ],
      render: (p) =>
        p.medium === 'cad-sheet'
          ? D.sheet(
              {
                ground: 'none',
                view: [88, 20, 26, 13],
                theme: p.theme,
                scale: +p.scale,
                label: 'CAD 도면의 축척 글자',
              },
              bar(p, 90, 28),
            )
          : D.sheet(
              {
                ground: 'none',
                view: [82, 21, 48, 24],
                theme: p.theme,
                scale: +p.scale,
                label: '축척 막대',
              },
              bar(p, 90, 36),
            ),
    },
    {
      zoom: 1.5,
      wide: true,
      id: 'north-scale-pair',
      ko: '방위·축척 세트',
      en: 'North and scale pair',
      also: ['방위표와 축척 막대', '방위 축척', '노스 스케일'],
      keywords: ['도면 모서리', '방위표 오른쪽에 막대', '왼쪽 아래', '한 세트로'],
      use: '장표나 웹의 도면 한 장에 방위표와 축척 막대를 함께 둘 때.',
      rules: [
        '왼쪽 아래 모서리가 먼저다. 가려지면 오른쪽 아래, 왼쪽 위, 오른쪽 위 순서로 옮긴다.',
        '축척과 방향이 같은 도면에는 한 세트만 둔다.',
        '단면도에는 막대만 둔다. 장표에서 북쪽이 위인 키맵에는 방위표를 두지 않고, 작은 겹친 지도에는 둘 다 두지 않는다.',
      ],
      diff: { 'scale-bar': '막대 하나가 아니라 방위표와 함께 모서리에 놓는 세트' },
      props: {
        corner: ['bl', 'br', 'tl', 'tr'],
        'bar-only': ['false', 'true'],
        scale: ['1200', '5000', '2000', '300'],
        theme: D.THEMES,
      },
      labels: {
        corner: '모서리',
        bl: '왼쪽 아래',
        br: '오른쪽 아래',
        tl: '왼쪽 위',
        tr: '오른쪽 위',
        'bar-only': '막대만 (단면도)',
        false: '아니오',
        true: '예',
        1200: '1:1200',
        5000: '1:5000',
        2000: '1:2000',
        300: '1:300',
      },
      parts: { arrow: '방위표', bar: '축척 막대' },
      tokens: [
        'draw/size-pair-gap',
        'draw/size-inset',
        'draw/size-north-deck',
        'draw/size-bar-line',
        'draw/size-bar-tick',
        'draw/text-bar',
        'draw/mark-ink',
      ],
      render: (p) =>
        D.sheet(
          {
            ground: 'none',
            view: PAIR_VIEW,
            theme: p.theme,
            scale: +p.scale,
            label: '도면 모서리의 방위·축척 세트',
          },
          D.line(D.rect(...PAIR_VIEW), 'opening') + pair(p),
        ),
    },
  ],
};

/* scale bar, deck form: a line with an end tick up at each end, "0" and "N m" over the ticks,
   no ratio text and no half mark. Its length is the longest round 5-200 m that keeps the bar
   within 14.1-28.2 mm (UI.draw.barLength). Line, tick and figures are CSS geometry from the roles;
   only the length (--_L, mm) comes from the scale. Origin: left end, bottom of the line.
   On a CAD sheet no bar is drawn: the view title states the scale as text (the firm rule), so the
   medium "cad-sheet" draws only "SCALE : 1/n" in the scale text role. Web uses the deck form (no web
   form is settled in the source). */
const bar = (p: Props, x: number, y: number) => {
  const s = +p.scale || 1200;
  if (p.medium === 'cad-sheet') {
    return `<g ${attrs('scale-bar', p)} data-mark transform="translate(${x} ${y})"><text class="draw-tx draw-scale-bar__ratio" x="0" y="0">SCALE : 1/${s}</text></g>`;
  }
  const L = D.barLength(s);
  return (
    `<g ${attrs('scale-bar', p)} data-mark transform="translate(${x} ${y})" style="--_L:${L.mm}">` +
    '<rect class="draw-scale-bar__line"/><rect class="draw-scale-bar__tick"/><rect class="draw-scale-bar__tick" data-end="end"/>' +
    '<text class="draw-tx draw-scale-bar__fig" data-anchor="middle" x="0" y="0">0</text>' +
    `<text class="draw-tx draw-scale-bar__fig" data-anchor="middle" data-end="end" x="0" y="0">${L.m} m</text></g>`
  );
};

/* north/scale pair, placed in a corner of the drawing (here a 48 x 24 mm crop of the site).
   Arrow (deck form, its own role size) left of the bar, a pair-gap apart; both stand on the bar
   line, and the bar's figures are lifted so the bar is as tall as the arrow (see orient.css).
   Inset from the drawing edge: draw/size-inset on every side (the source names a larger inset
   at the right, unit unclear; not taken). The roles' defaults set the corner position here;
   the parts inside follow the roles in CSS. */
/* the drawing box the pair sits in; its edge is drawn so the inset reads. Sized to what a cell
   shows at the item zoom 1.5 (about 44 x 17 mm) */
const PAIR_VIEW: [number, number, number, number] = [62, 24, 42, 15];
const pair = (p: Props) => {
  /* role values when a page is there (panel edits count), else the defaults (export without a browser) */
  const role = (n: string, d: number) => {
    try {
      return parseFloat(getComputedStyle(roleHost()).getPropertyValue('--draw-' + n)) || d;
    } catch (e) {
      return d;
    }
  };
  const d = role('size-north-deck', 6),
    gap = role('size-pair-gap', 2.82),
    inset = role('size-inset', 3.53);
  const L = D.barLength(+p.scale || 1200).mm;
  const only = p['bar-only'] === 'true';
  const w = only ? L : d + gap + L;
  const [vx, vy, vw, vh] = PAIR_VIEW;
  const left = p.corner === 'br' || p.corner === 'tr' ? vx + vw - inset - w : vx + inset;
  const base = p.corner === 'tl' || p.corner === 'tr' ? vy + inset + d : vy + vh - inset;
  const arrow = only
    ? ''
    : north({ form: 'deck', letter: 'false', rotation: '0', theme: p.theme }, 0, 0);
  return (
    `<g ${attrs('north-scale-pair', p)} data-mark transform="translate(${D.f(left)} ${D.f(base)})">` +
    (only ? '' : `<g class="draw-north-scale-pair__arrow">${arrow}</g>`) +
    `<g class="draw-north-scale-pair__bar">${bar({ scale: p.scale, medium: 'deck', theme: p.theme }, 0, 0)}</g></g>`
  );
};

UI.draw.north = north;
UI.draw.bar = bar;
