/* Topic: 번호와 표시 (Numbers and marks). Registry and drawing; the look is in marks.css.
   Same pattern as orient.ts: a mark function returns a <g ${attrs(id, p)} data-mark> at a paper
   position (mm), render(p) puts it on the shared sample (UI.draw.sheet) cropped about 2:1 so the
   mark reads at cell size, and every geometry a role sets is CSS (r, x, y, width, height,
   transform), so editing the role in the right panel redraws the mark. */
import { UI, type Topic, type Props } from '../../ui/ui';
import '../draw';
import type { SheetOptions } from '../draw';

const { attrs } = UI;
const D = UI.draw;

/* a numbered circle: kind "place" (filled ink, figure on ink) or "sequence" (paper inside,
   ink edge, ink figure). The figure is centred on the circle. */
const numbered = (id: string, p: Props, x: number, y: number, n: number | string) =>
  `<g ${attrs(id, { ...p, number: String(n) })} data-mark transform="translate(${x} ${y})"><circle class="${'draw-' + id}__dot"/><text class="draw-tx ${'draw-' + id}__fig" data-anchor="middle" x="0" y="0">${n}</text></g>`;

/* a building drawn as a solid mass, only as large as the marks on it need, in the drawings' ink (issue #318) */
const mass = () =>
  `<path class="draw-fill" d="${D.rect(106, 57, 35, 21)}" style="--_f:var(--draw-build-ink)"/>`;

/* stage point on a progress line: two past points, this point (its state is the property), two
   next points. Done part of the line in ink, the rest in the secondary line colour. */
const STAGE_X = [76, 85, 94, 103, 112],
  STAGE_Y = 64;
const stages = (p: Props) => {
  const states = ['past', 'past', p.state, 'next', 'next'];
  const done = p.state === 'next' ? STAGE_X[1] : STAGE_X[2];
  const pts = STAGE_X.map((x, i) =>
    i === 2
      ? `<g ${attrs('stage-point', p)} data-mark transform="translate(${x} ${STAGE_Y})"><circle class="draw-stage-point__dot"/></g>`
      : `<g class="draw-stage-point__other" data-state="${states[i]}" transform="translate(${x} ${STAGE_Y})"><circle class="draw-stage-point__dot"/></g>`,
  ).join('');
  return (
    `<path class="draw-stage-point__track" data-done="true" d="M${STAGE_X[0]! - 6} ${STAGE_Y}H${done}"/>` +
    `<path class="draw-stage-point__track" d="M${done} ${STAGE_Y}H${STAGE_X[4]! + 6}"/>${pts}`
  );
};

/* entry mark: a triangle whose tip sits on the building outline and points inward. Drawn with
   the tip at the origin pointing up (toward -y), base below; the rotation turns it about the tip.
   A CAD drawing and a deck page each have their own size. */
const entry = (p: Props, x: number, y: number) =>
  `<g ${attrs('entry-mark', p)} data-mark transform="translate(${x} ${y}) rotate(${+p.rotation || 0})"><rect class="draw-entry-mark__tri"/></g>`;

export const marks: Topic = {
  id: 'marks',
  ko: '번호와 표시',
  en: 'Numbers and marks',
  group: 'parts',
  system: 'drawing',
  note: '도면 위의 자리, 순서, 단계, 들어가는 곳을 짚어 주는 작은 기호',
  items: [
    {
      zoom: 1.5,
      id: 'place-mark',
      ko: '장소 번호',
      en: 'Place mark',
      also: ['위치 번호', '번호 원', '넘버링'],
      keywords: ['검은 원 안에 흰 숫자', '도면 위 자리 표시', '본문과 짝지은 번호', '배치도 번호'],
      use: '도면의 한 자리를 번호로 짚고 본문에서 같은 번호로 설명할 때.',
      rules: ['건물을 검게 칠한 도면에서는 순서 번호를 쓴다.', '기호 뒤에 흰 바탕을 깔지 않는다.'],
      diff: { 'sequence-mark': '속이 채워진 원, 순서 번호는 속이 빈 원이다' },
      props: { number: ['1', '2', '12'], theme: D.THEMES },
      labels: { number: '숫자' },
      parts: { dot: '채운 원', fig: '숫자' },
      tokens: ['draw/size-mark', 'draw/text-mark', 'draw/mark-ink', 'draw/mark-on-ink'],
      render: (p) => {
        const n = +p.number || 1;
        return D.sheet(
          {
            ground: 'site',
            view: [116, 24, 48, 24],
            at: [144, 37.5],
            theme: p.theme,
            label: '배치도의 장소 번호',
          } as SheetOptions,
          numbered('place-mark', p, 128, 43, n) +
            numbered('place-mark', p, 160, 36, n + 1) +
            numbered('place-mark', p, 142, 32.5, n + 2),
        );
      },
    },
    {
      zoom: 1.5,
      id: 'sequence-mark',
      ko: '순서 번호',
      en: 'Sequence mark',
      also: ['테두리 번호', '빈 원 번호', '동선 순서'],
      keywords: ['흰 원에 검은 테두리', '검게 칠한 건물 위', '순서대로', '동선 번호'],
      use: '건물을 검게 칠한 도면 위에 번호를 둘 때.',
      rules: ['그런 도면에서는 모든 번호를 이 모양으로 쓴다.', '순서가 있으면 1부터 차례로 둔다.'],
      diff: { 'place-mark': '속이 빈 원이어서 검은 건물 위에서도 보인다' },
      props: { number: ['1', '2', '12'], theme: D.THEMES },
      labels: { number: '숫자' },
      parts: { dot: '테두리 원', fig: '숫자' },
      tokens: [
        'draw/size-mark',
        'draw/size-mark-edge',
        'draw/text-mark',
        'draw/mark-ink',
        'draw/paper',
        'draw/building',
      ],
      render: (p) => {
        const n = +p.number || 1;
        return D.sheet(
          {
            ground: 'site',
            view: [104, 58, 44, 22],
            theme: p.theme,
            label: '검게 칠한 건물 위의 순서 번호',
          },
          mass() +
            numbered('sequence-mark', p, 113, 64, n) +
            numbered('sequence-mark', p, 124, 72, n + 1) +
            numbered('sequence-mark', p, 134, 63, n + 2),
        );
      },
    },
    {
      zoom: 2,
      id: 'stage-point',
      ko: '단계 점',
      en: 'Stage point',
      also: ['진행 점', '단계 표시', '타임라인 점'],
      keywords: ['진행 선 위의 빈 점', '지난 단계', '지금 단계', '다음 단계'],
      use: '일의 진행이나 시간 순서를 한 줄로 보여 줄 때.',
      rules: [
        '지금 단계만 크게, 지난 단계는 진한 테두리로, 다음 단계는 흐린 테두리로 둔다.',
        '숫자는 넣지 않는다.',
      ],
      diff: { 'sequence-mark': '숫자 없는 점이고 도면이 아니라 진행 선 위에 놓는다' },
      props: { state: ['now', 'past', 'next'], theme: D.THEMES },
      labels: { state: '상태', now: '지금', past: '지난 단계', next: '다음 단계' },
      parts: { dot: '빈 점', track: '진행 선' },
      tokens: [
        'draw/size-mark',
        'draw/size-mark-edge',
        'draw/size-bar-line',
        'draw/mark-ink',
        'draw/line-secondary',
        'draw/paper',
      ],
      render: (p) =>
        D.sheet(
          { ground: 'none', view: [70, 52, 48, 24], theme: p.theme, label: '진행 선 위의 단계 점' },
          stages(p),
        ),
    },
    {
      zoom: 3,
      id: 'entry-mark',
      ko: '진입 표시',
      en: 'Entry mark',
      also: ['출입구 표시', '입구 삼각형', '주출입구'],
      keywords: ['안쪽을 가리키는 삼각형', '건물 입구', '주출입구는 채움', '부출입구는 빈 삼각형'],
      use: '평면도나 배치도에서 건물에 들어가는 곳을 짚을 때.',
      rules: [
        '삼각형 끝을 건물 외곽선 위에 두고 안쪽을 향하게 한다.',
        '주출입구는 채운 삼각형, 부출입구는 빈 삼각형이다.',
        '막대 꼬리와 흰 바탕을 달지 않는다.',
      ],
      diff: { 'place-mark': '자리가 아니라 들어가는 방향을 알려 준다' },
      props: {
        kind: ['main', 'secondary'],
        medium: ['firm', 'deck'],
        rotation: ['0', '90', '180', '270'],
        theme: D.THEMES,
      },
      labels: {
        kind: '종류',
        main: '주출입구 (채움)',
        secondary: '부출입구 (빈 삼각형)',
        rotation: '회전',
        0: '0°',
        90: '90°',
        180: '180°',
        270: '270°',
      },
      parts: { tri: '삼각형' },
      tokens: [
        'draw/size-entry-base',
        'draw/size-entry-height',
        'draw/size-entry-base-deck',
        'draw/size-entry-height-deck',
        'draw/size-entry-edge',
        'draw/mark-ink',
      ],
      render: (p) =>
        D.sheet(
          {
            ground: 'plan',
            view: [88, 87, 24, 12],
            theme: p.theme,
            label: '평면도 입구의 진입 표시',
          },
          entry(p, 100, 94),
        ),
    },
  ],
};

UI.draw.entry = entry;
/* for pages outside the catalogue (the layout helpers): a place mark (filled) or a sequence mark (outlined),
   centred on (x, y), drawn exactly as the items above */
UI.draw.mark = (kind: string, n: number | string, x = 0, y = 0, p: Props = {}) =>
  numbered(kind === 'sequence' ? 'sequence-mark' : 'place-mark', p, x, y, n);
