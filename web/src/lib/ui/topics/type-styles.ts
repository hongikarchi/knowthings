/* Topic: 글자 다루기 (Type styles). Registry and behaviour; the look is in type-styles.css.
   The words for what is done to text: weight, spacing, line height, alignment, cutting a long line,
   lines drawn on text, marking, figures of one width, the order of sizes and the length of a line.
   Each sample is one specimen and a switch; what the switch sets is written beside it in mono.
   Values that are roles (the type sizes, the tracking) are read from the roles when drawn. */
import { roleHost, watchRoles } from '../role-host';
import { UI, type Topic, type El } from '../ui';

const { icon, $, $$, on } = UI;

const read = (name: string) => getComputedStyle(roleHost()).getPropertyValue(name).trim();
const lhPx = (k: number) => `${Math.round(parseFloat(read('--type-label')) * k * 10) / 10}px`;
const num = (name: string) => read(name).replace(/px$/, '');

/* a specimen with a switch above it; the switch sets data-v on the root and writes the readout */
const sw = (
  id: string,
  label: string,
  list: [string, string, string, string][],
  current: string,
  body: string,
  out: string,
) => `<div class="demo-type-switch" data-ui="type-styles-switch" data-for="${id}" data-v="${current}">
      <span class="demo-type-switch__bar"><span class="ui-segmented-control" data-size="s" role="radiogroup" aria-label="${label}" data-ui="radios">${list
        .map(
          ([v, html, name, said]) =>
            `<button type="button" role="radio" data-value="${v}" data-out="${UI.esc(said)}" aria-checked="${v === current}" tabindex="${v === current ? 0 : -1}"${name ? ` aria-label="${name}"` : ''}>${html}</button>`,
        )
        .join(
          '',
        )}</span><output class="demo-type-switch__out ui-mono">${UI.esc(out)}</output></span>
      ${body}
    </div>`;

const para =
  '제출물은 패널 두 장과 설명서 한 부입니다. 접수는 금요일 17시까지이며 늦은 제출은 받지 않습니다.';
/* a shorter text for the line-length specimen: four lines at the fitting width, so the cell holds it */
const lineText = '제출물은 패널 두 장과 설명서 한 부입니다. 접수는 금요일 17시까지입니다.';
const longName = '1층 평면도 계획안 수정본 최종 확인용 v3.pdf';
const roles = [
  ['display', '도면 목록', 600],
  ['title', '1층 평면도', 600],
  ['body', '벽 두께를 고쳤습니다.', 400],
  ['label', 'A-101 · 1:200', 400],
  ['small', '12월 10일 수정', 400],
];
const lengths = { short: '4.5rem', fit: '9rem', long: '100%' };

export const typeStyles: Topic = {
  id: 'type-styles',
  ko: '글자 다루기',
  en: 'Type styles',
  group: 'terms',
  kind: 'term',
  note: '글자의 굵기, 사이, 줄, 맞춤을 부르는 말',
  items: [
    {
      id: 'font-weight',
      ko: '굵기',
      en: 'Font weight',
      also: ['폰트 웨이트', '볼드', '두께'],
      keywords: ['글자 두께', '가늘게 굵게', '볼드', '제목만 진하게'],
      use: '중요한 글을 크기 대신 두께로 가를 때.',
      diff: { 'type-hierarchy': '크기가 아니라 두께 하나' },
      tokens: [],
      wide: true,
      stage: () =>
        sw(
          'font-weight',
          '굵기',
          [
            ['400', '<span class="ui-mono">400</span>', '보통 400', 'Regular'],
            ['500', '<span class="ui-mono">500</span>', '중간 500', 'Medium'],
            ['600', '<span class="ui-mono">600</span>', '굵게 600', 'SemiBold'],
          ],
          '600',
          `<span class="ui-font-weight"><b>1층 평면도</b><span>A-101 · 벽 두께 수정</span></span>`,
          'SemiBold',
        ),
    },
    {
      id: 'letter-spacing',
      ko: '자간',
      en: 'Letter spacing',
      also: ['트래킹', '글자 간격', '커닝'],
      keywords: ['글자 사이 간격', '글자를 벌리고 좁힘', '트래킹', '빽빽하거나 성긴 글'],
      use: '글자 사이를 고르게 좁히거나 벌릴 때.',
      diff: { 'line-height': '옆 글자 사이, 줄 사이가 아니다' },
      tokens: ['type/tracking'],
      wide: true,
      stage: () =>
        sw(
          'letter-spacing',
          '자간',
          [
            ['tight', '좁게', '', '-0.06em'],
            ['base', '기본', '', `${read('--type-tracking')}`],
            ['wide', '넓게', '', '0.12em'],
          ],
          'base',
          `<span class="ui-letter-spacing"><b>설계 공모 제출</b><span class="ui-mono">A-101  0</span></span>`,
          read('--type-tracking'),
        ),
    },
    {
      id: 'line-height',
      ko: '행간',
      en: 'Line height',
      also: ['줄 간격', '리딩', '줄 높이'],
      keywords: ['줄 사이 간격', '줄 높이', '줄이 붙거나 벌어짐', '문단이 빽빽함'],
      use: '여러 줄 글이 편히 읽히게 줄 사이를 줄 때.',
      diff: { 'letter-spacing': '줄 사이, 글자 사이가 아니다' },
      tokens: [],
      wide: true,
      stage: () =>
        sw(
          'line-height',
          '행간',
          [
            ['1.2', '<span class="ui-mono">1.2</span>', '좁게 1.2', lhPx(1.2)],
            ['1.5', '<span class="ui-mono">1.5</span>', '보통 1.5', lhPx(1.5)],
            ['1.8', '<span class="ui-mono">1.8</span>', '넓게 1.8', lhPx(1.8)],
          ],
          '1.5',
          `<p class="ui-line-height demo-type-bands">${para}</p>`,
          lhPx(1.5),
        ),
    },
    {
      id: 'text-align',
      ko: '정렬',
      en: 'Text alignment',
      also: ['글 정렬', '왼쪽 맞춤', '양끝 맞춤'],
      keywords: ['왼쪽 맞춤 가운데 맞춤', '글줄을 맞추는 쪽', '양끝 맞춤', '오른쪽에 붙은 글'],
      use: '글줄의 어느 쪽을 맞출지 정할 때.',
      diff: { 'tabular-numbers': '숫자는 오른쪽 맞춤으로 자리를 맞춘다' },
      tokens: [],
      wide: true,
      stage: () =>
        sw(
          'text-align',
          '정렬',
          [
            ['left', icon('align-left'), '왼쪽 맞춤', 'left'],
            ['center', icon('align-center'), '가운데 맞춤', 'center'],
            ['right', icon('align-right'), '오른쪽 맞춤', 'right'],
            ['justify', icon('align-justify'), '양끝 맞춤', 'justify'],
          ],
          'left',
          `<p class="ui-text-align">${para}</p>`,
          'left',
        ),
    },
    {
      id: 'truncation',
      ko: '말줄임',
      en: 'Truncation',
      also: ['말줄임표', '엘립시스', '줄 수 제한'],
      keywords: ['끝에 점 세 개', '넘치면 자름', '두 줄까지만 보임', '가운데를 줄인 파일 이름'],
      use: '긴 이름을 칸에 맞춰 줄이고 끝은 남길 때.',
      diff: { 'line-length': '자르고 줄임표를 단다' },
      tokens: [],
      wide: true,
      stage: () =>
        sw(
          'truncation',
          '말줄임',
          [
            ['end', '끝', '끝을 줄임', 'ellipsis'],
            ['clamp', '두 줄', '두 줄까지', 'clamp 2'],
            ['middle', '가운데', '가운데를 줄임', 'middle'],
          ],
          'end',
          `<span class="ui-truncation" title="${longName}">${icon('file')}<span class="ui-truncation__text"><span class="ui-truncation__all">${longName}</span><span class="ui-truncation__head">${longName.slice(0, -7)}</span><span class="ui-truncation__tail">${longName.slice(-7)}</span></span></span>`,
          'ellipsis',
        ),
    },
    {
      id: 'text-decoration',
      ko: '글자 장식',
      en: 'Text decoration',
      also: ['밑줄', '취소선', '언더라인'],
      keywords: ['밑줄', '취소선', '글자에 긋는 줄', '점선 밑줄', '물결 밑줄'],
      use: '글에 선을 그어 뜻을 더할 때.',
      diff: { highlight: '바탕이 아니라 선을 긋는다' },
      tokens: [],
      wide: true,
      stage: () => `<ul class="ui-text-decoration" data-ui="text-decoration">
          <li><span class="ui-mono">underline</span><a href="#" class="ui-link" data-type="inline">제출 안내</a></li>
          <li><span class="ui-mono">line-through</span><button type="button" class="ui-text-decoration__done" aria-pressed="true">${icon('check')}<span>도면 번호 맞추기</span></button></li>
          <li><span class="ui-mono">dotted</span><abbr class="ui-text-decoration__term" title="대지 면적에 대한 건축 면적의 비율" tabindex="0">건폐율</abbr></li>
          <li><span class="ui-mono">wavy</span><button type="button" class="ui-text-decoration__typo" aria-label="맞춤법 고치기: 갯수를 개수로">${icon('alert')}<span>갯수</span></button></li>
        </ul>`,
    },
    {
      id: 'highlight',
      ko: '하이라이트',
      en: 'Highlight',
      also: ['형광펜', '마킹', '강조 표시'],
      keywords: ['형광펜 칠', '글자 뒤 색 띠', '강조 칠', '중요한 말에 칠'],
      use: '글 속 중요한 말을 바탕 칠로 짚을 때.',
      diff: {
        'match-highlight': '찾은 말이 아니라 짚을 말',
        'text-decoration': '선이 아니라 바탕을 칠한다',
      },
      tokens: [],
      wide: true,
      stage: () =>
        `<p class="ui-highlight" data-ui="highlight">${[
          ['제출물은 ', ''],
          ['패널 두 장', 'b'],
          ['과 설명서 한 부입니다. 접수는 ', ''],
          ['금요일 17시', 'a'],
          ['까지이며 ', ''],
          ['늦은 제출은 받지 않습니다', 'b'],
          ['.', ''],
        ]
          .map(([t, k]) =>
            k
              ? `<mark class="ui-highlight__bit" role="button" tabindex="0" aria-pressed="${k === 'a'}">${t}</mark>`
              : t,
          )
          .join('')}<span class="ui-highlight__hint">말을 누르면 칠하고 지웁니다</span></p>`,
    },
    {
      id: 'tabular-numbers',
      ko: '고정폭 숫자',
      en: 'Tabular numbers',
      also: ['탭 숫자', '모노 숫자', 'tnum'],
      keywords: ['숫자 폭이 같음', '세로로 자리가 맞는 숫자', '표에 쓰는 숫자', '자릿수가 줄 맞음'],
      use: '숫자를 세로로 견주거나 바뀌는 수를 보일 때.',
      diff: {
        'text-align': '자리를 맞추려면 폭도 같아야',
        tabular: '견본일 뿐, 실제로 붙이는 것은 ui-tabular',
      },
      tokens: [],
      wide: true,
      stage: () =>
        sw(
          'tabular-numbers',
          '숫자 폭',
          [
            ['proportional', '비례', '비례 숫자', 'pnum'],
            ['tabular', '고정폭', '고정폭 숫자', 'tnum'],
          ],
          'proportional',
          `<span class="ui-tabular-numbers">${[
            ['대지 면적', '1,111.11'],
            ['연면적', '7,204.58'],
            ['합계', '8,315.69'],
          ]
            .map(
              ([k, v]) =>
                `<span><span>${k}</span><span class="ui-tabular-numbers__n">${v}</span></span>`,
            )
            .join('')}</span>`,
          'pnum',
        ),
    },
    {
      id: 'type-hierarchy',
      ko: '글자 위계',
      en: 'Type hierarchy',
      also: ['타이포 위계', '타입 스케일', '글자 크기 단계'],
      keywords: [
        '제목 본문 주석의 크기 차이',
        '큰 글자 작은 글자 순서',
        '중요한 순서대로 보임',
        '글자 크기 단계',
      ],
      use: '읽을 순서를 글자 크기와 두께로 정할 때.',
      diff: { 'font-weight': '크기, 두께, 색을 함께 쓴다' },
      tokens: ['type/display', 'type/title', 'type/body', 'type/label', 'type/small'],
      wide: true,
      stage: () =>
        `<button type="button" class="ui-type-hierarchy" data-ui="type-hierarchy" aria-pressed="false" aria-label="위계를 지우고 보기">${roles
          .map(
            ([r, t, w]) =>
              `<span data-role="${r}"><span class="ui-type-hierarchy__text">${t}</span><span class="ui-type-hierarchy__val ui-mono">${r} <span data-val="--type-${r}">${num('--type-' + r)}</span>${w === 600 ? ' · 600' : ''}</span></span>`,
          )
          .join('')}</button>`,
    },
    {
      id: 'line-length',
      ko: '글줄 길이',
      en: 'Line length',
      also: ['한 줄 글자 수', '메저', '본문 폭'],
      keywords: ['한 줄에 들어가는 글자 수', '너무 긴 줄', '읽기 편한 폭', '본문이 좁거나 넓음'],
      use: '본문 한 줄이 너무 길지 않게 폭을 막을 때.',
      diff: {
        truncation: '자르지 않고 다음 줄로 넘긴다',
        'single-column': '그 본문 폭을 정하는 기준',
      },
      tokens: [],
      wide: true,
      stage: () =>
        sw(
          'line-length',
          '글줄 길이',
          [
            ['short', '짧게', '짧게', ''],
            ['fit', '알맞게', '알맞게', ''],
            ['long', '길게', '길게', ''],
          ],
          'fit',
          `<span class="ui-line-length"><p>${lineText}</p></span>`,
          '',
        ),
    },
  ],
};

/* type-styles-switch: the segments set data-v and write what they set; line length counts its first line */
const firstLine = (p: El) => {
  const t = p.firstChild as Text,
    r = document.createRange();
  let top = null,
    n = 0;
  for (let i = 0; i < t.length; i++) {
    r.setStart(t, i);
    r.setEnd(t, i + 1);
    const b = r.getBoundingClientRect();
    if (!b.width) continue;
    if (top === null) top = b.top;
    if (b.top > top + 2) break;
    if (t.data[i]!.trim()) n++;
  }
  return n;
};
UI.part('type-styles-switch', (el) => {
  const out = $('.demo-type-switch__out', el);
  const say = (b?: El) => {
    if (el.dataset.for === 'line-length') {
      const p = $('.ui-line-length p', el);
      requestAnimationFrame(() => {
        out.textContent = `한 줄 ${firstLine(p)}자`;
      });
    } else if (b) out.textContent = b.dataset.out!;
  };
  on(el, 'ui-pick', (e) => {
    el.dataset.v = e.detail.dataset.value;
    say(e.detail);
  });
  if (el.dataset.for === 'line-length') {
    say();
    new ResizeObserver(() => say()).observe($('.ui-line-length p', el));
  }
  if (el.dataset.for === 'letter-spacing')
    watchRoles(() => {
      const b = $('[data-value="base"]', el);
      b.dataset.out = read('--type-tracking');
      if (el.dataset.v === 'base') out.textContent = b.dataset.out;
    });
});

/* text-decoration: the done row strikes and unstrikes; the misspelt word is put right */
UI.part('text-decoration', (el) => {
  const done = $('.ui-text-decoration__done', el),
    typo = $('.ui-text-decoration__typo', el);
  on(done, 'click', () =>
    done.setAttribute('aria-pressed', String(done.getAttribute('aria-pressed') !== 'true')),
  );
  on(typo, 'click', () => {
    const fixed = typo.dataset.fixed !== 'true';
    typo.dataset.fixed = String(fixed);
    typo.innerHTML = fixed
      ? `${icon('check')}<span>개수</span>`
      : `${icon('alert')}<span>갯수</span>`;
    typo.setAttribute(
      'aria-label',
      fixed ? '맞춤법을 고쳤습니다. 다시 누르면 되돌립니다' : '맞춤법 고치기: 갯수를 개수로',
    );
  });
});

/* highlight: a press on a phrase marks it or clears it */
UI.part('highlight', (el) => {
  const flip = (b: El) =>
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
  on(el, 'click', (e) => {
    const b = e.target.closest('.ui-highlight__bit');
    if (b) flip(b);
  });
  on(el, 'keydown', (e) => {
    const b = e.target.closest('.ui-highlight__bit');
    if (b && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      flip(b);
    }
  });
});

/* type-hierarchy: a press takes the hierarchy away (everything body size and weight) and back;
   the numbers follow the type roles */
UI.part('type-hierarchy', (el) => {
  on(el, 'click', () => {
    const flat = el.getAttribute('aria-pressed') !== 'true';
    el.setAttribute('aria-pressed', String(flat));
    el.setAttribute('aria-label', flat ? '위계를 되살려 보기' : '위계를 지우고 보기');
  });
  const fresh = () =>
    $$('[data-val]', el).forEach((x) => {
      x.textContent = num(x.dataset.val!);
    });
  watchRoles(fresh);
});
