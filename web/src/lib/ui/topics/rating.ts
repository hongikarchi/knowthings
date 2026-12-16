/* Topic: 평가 (Rating). Registry and behaviour; the look is in rating.css.
   Asking for a judgement and showing the judgements of many. Stars, thumbs and hearts are ink, never
   the point colour: a mark of opinion is not "here, now". Faces come from the line icon table; no emoji.
   The prompt card is drawn like the desktop tool's question card. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, $, $$, on } = UI;

const words = ['', '아쉬워요', '그저 그래요', '괜찮아요', '좋아요', '아주 좋아요'];

/* star rating: five stars in a radio group; hovering previews, a press sets */
const stars = (p: Props, name = '검토 평가') => {
  const v = Number(p.value);
  return `<span ${attrs('star-rating', p)} role="radiogroup" aria-label="${name}" data-ui="star-rating" data-value="${v}">${[
    1, 2, 3, 4, 5,
  ]
    .map(
      (n) =>
        `<button type="button" role="radio" class="ui-star-rating__star" data-value="${n}" aria-label="${n}점" aria-checked="${n === v}" tabindex="${n === (v || 1) ? 0 : -1}"${n <= v ? ' data-on' : ''}${p.state === 'disabled' ? ' disabled' : ''}>${icon('star')}</button>`,
    )
    .join(
      '',
    )}<span class="ui-star-rating__word" aria-live="polite">${v ? words[v] : '골라 주세요'}</span></span>`;
};

/* rating display: the average in mono, stars filled to the exact fraction, and how many. It is one picture of the
   score (role="img"), named in words: a plain span's aria-label is not read, and the parts alone read as bare
   numbers ("4.6 (128)"); the parts are hidden, as a picture's parts are. With layout=stars only the stars show, so
   only the stars are drawn and the name holds no count (the review card's head). The name says the score as it is
   shown. */
const shown = (score: number, count: number, p: Props = {}) =>
  `<span ${attrs('rating-display', p)} role="img" aria-label="5점 중 ${+score.toFixed(1)}점${p.layout === 'stars' ? '' : `, 리뷰 ${count}개`}">${p.layout === 'stars' ? '' : `<b class="ui-rating-display__score" aria-hidden="true">${score.toFixed(1)}</b>`}<span class="ui-rating-display__stars" style="--_fill:${(score / 5) * 100}%" aria-hidden="true"><span>${icon('star').repeat(5)}</span><span>${icon('star').repeat(5)}</span></span>${p.layout === 'stars' ? '' : p.layout === 'summary' ? `<span class="ui-rating-display__count" aria-hidden="true">리뷰 ${count}개</span>` : `<span class="ui-rating-display__count" aria-hidden="true">(${count})</span>`}</span>`;

/* rating distribution: one bar per star count; a row is read as its words (별 5개, 리뷰 82개), its digits shown */
const spread: [number, number][] = [
  [5, 82],
  [4, 31],
  [3, 9],
  [2, 4],
  [1, 2],
];
const distribution = (p: Props) =>
  `<div ${attrs('rating-distribution', p)} data-ui="rating-distribution">${p.summary === 'true' ? `<div class="ui-rating-distribution__sum"><b aria-hidden="true">4.4</b>${shown(4.4, 128)}</div>` : ''}<ul class="ui-rating-distribution__bars">${spread
    .map(
      ([n, c]) =>
        `<li><button type="button" class="ui-rating-distribution__row" aria-pressed="false" data-n="${n}" data-c="${c}"><span class="ui-rating-distribution__n">${UI.countWords(n, `별 ${n}개,`)}${icon('star')}</span><i class="ui-rating-distribution__bar"><i style="width:${Math.round((c / 82) * 100)}%"></i></i><span class="ui-rating-distribution__c">${UI.countWords(c, `리뷰 ${c}개`)}</span></button></li>`,
    )
    .join('')}</ul></div>`;

/* thumbs rating: up or down, one at a time */
const thumbs = (p: Props) =>
  `<span ${attrs('thumbs-rating', p)} data-ui="thumbs-rating" role="group" aria-label="이 답이 도움이 됐나요">${(
    [
      ['up', 'thumb-up', '도움이 됨'],
      ['down', 'thumb-down', '도움이 안 됨'],
    ] as [string, string, string][]
  )
    .map(
      ([k, g, t]) =>
        `<button type="button" class="ui-thumbs-rating__btn" data-k="${k}" aria-label="${t}" aria-pressed="${p.selected === k}">${icon(g)}</button>`,
    )
    .join('')}</span>`;

/* like button: a heart and its count. Its name is a hidden 좋아요 and, with a count, the count's words (좋아요 12개);
   an aria-label would hide the count. */
const like = (p: Props) =>
  `<button type="button" ${attrs('like-button', p)} data-ui="like-button" aria-pressed="${p.pressed}">${icon('heart')}<span class="ui-vh">좋아요</span>${p.count === 'true' ? `<span class="ui-like-button__count">${UI.countWords(p.pressed === 'true' ? 13 : 12)}</span>` : ''}</button>`;

/* emoji reactions: line faces with counts; a press adds yours */
const faces: [string, string, number][] = [
  ['thumb-up', '좋아요', 4],
  ['laugh', '웃겨요', 2],
  ['heart', '고마워요', 1],
];
const extra: [string, string][] = [
  ['smile', '좋네요'],
  ['meh', '글쎄요'],
  ['frown', '아쉬워요'],
  ['sparkle', '멋져요'],
];
/* a chip's name is its hidden word and its count's words (좋아요 4개); an aria-label would hide the count's words */
const reaction = (g: string, t: string, n: number, mine: boolean) =>
  `<button type="button" class="ui-emoji-reactions__chip" aria-pressed="${mine}" data-g="${g}" data-t="${t}">${icon(g)}<span class="ui-vh">${t}</span><span class="ui-emoji-reactions__count">${UI.countWords(n)}</span></button>`;
const reactions = (p: Props) =>
  `<div ${attrs('emoji-reactions', p)} data-ui="emoji-reactions">${faces.map(([g, t, n], i) => reaction(g, t, n + (p.state === 'reacted' && i === 0 ? 1 : 0), p.state === 'reacted' && i === 0)).join('')}<span class="ui-emoji-reactions__add"><button type="button" class="ui-emoji-reactions__chip" data-add aria-haspopup="menu" aria-expanded="false" aria-label="반응 더하기">${icon('plus')}</button><span class="ui-float ui-emoji-reactions__pick" role="menu" hidden>${extra.map(([g, t]) => `<button type="button" role="menuitem" tabindex="-1" aria-label="${t}" title="${t}" data-g="${g}" data-t="${t}">${icon(g)}</button>`).join('')}</span></span></div>`;

/* nps scale: 0 to 10, with the meaning of the two ends */
const nps = (p: Props) =>
  `<div ${attrs('nps-scale', p)}><span class="ui-nps-scale__row" role="radiogroup" aria-label="동료에게 권할 마음" data-ui="radios nps-scale">${Array.from(
    { length: 11 },
    (_, n) =>
      `<button type="button" role="radio" class="ui-nps-scale__n" aria-checked="${String(p.value) === String(n)}" tabindex="${(p.value === 'none' ? n === 0 : String(p.value) === String(n)) ? 0 : -1}">${n}</button>`,
  ).join(
    '',
  )}</span><span class="ui-nps-scale__ends"><span>전혀 아니다</span><span>꼭 권한다</span></span></div>`;

/* review card: who, when, how many stars, what they said */
const review = (p: Props) =>
  `<article ${attrs('review-card', p)} data-ui="review-card"><header class="ui-review-card__head"><span class="ui-avatar" data-size="s">이</span><b>이설계</b><span class="ui-review-card__date">12.08</span>${shown(4, 1, { layout: 'stars' })}</header><p class="ui-review-card__text">축척 표시가 분명해서 현장에서 바로 읽힙니다. 단면도 번호가 평면도와 이어지면 더 좋겠습니다.</p>${p.layout === 'full' ? `<footer class="ui-review-card__foot"><button type="button" class="ui-review-card__more">더 보기</button><button type="button" class="ui-review-card__help" aria-pressed="false">${icon('thumb-up')}도움이 됨<span class="ui-review-card__count">${UI.countWords(3)}</span></button></footer>` : ''}</article>`;

/* rating prompt: a card that asks once, at a good moment, and can be put off */
const prompt = (p: Props, live?: boolean) =>
  `<div ${attrs('rating-prompt', p)}${live ? ' data-ui="rating-prompt"' : ''} role="dialog" aria-label="평가 요청"><p class="ui-rating-prompt__head"><span>제출을 마쳤습니다</span>${live ? `<button type="button" class="ui-rating-prompt__close" aria-label="나중에">${icon('close')}</button>` : ''}</p><p class="ui-rating-prompt__title">이 도구가 쓸 만했나요?</p>${stars({ value: '0', size: 's', state: 'default' }, '도구 평가')}<p class="ui-rating-prompt__thanks" hidden>${icon('check')}고맙습니다. 다음 판에 반영합니다.</p></div>`;

export const rating: Topic = {
  id: 'rating',
  ko: '평가',
  en: 'Rating',
  group: 'parts',
  note: '좋고 나쁨을 묻고, 모인 평가를 보여 주는 것',
  items: [
    {
      id: 'star-rating',
      ko: '별점',
      en: 'Star rating',
      also: ['별점 주기', '레이팅', '평점 입력'],
      keywords: [
        '별 다섯 개를 눌러 매기기',
        '별을 채우는 점수',
        '몇 점 줄지 고르기',
        '마우스를 올리면 별이 차오름',
      ],
      use: '좋고 나쁨을 다섯 단계로 매기게 할 때.',
      diff: {
        'rating-display': '누르면 점수가 매겨진다',
        'thumbs-rating': '둘이 아니라 다섯 단계',
      },
      props: { value: ['4', '0', '5'], size: ['m', 's'], state: ['default', 'disabled'] },
      labels: { value: '점수', 0: '안 고름', 4: '4점', 5: '5점', m: '보통', s: '작게' },
      parts: { 별: 'star', 말: 'label' },
      tokens: [
        'color/ink',
        'color/ink-2',
        'color/line-control',
        'type/label',
        'space/2',
        'size/hit-touch',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => stars(p),
      stage: (p) =>
        `<div class="demo-rating-ask"><b>이번 검토는 어땠나요?</b>${stars({ ...p, value: '0' })}</div>`,
    },
    {
      id: 'rating-display',
      ko: '평점 표시',
      en: 'Rating display',
      also: ['평균 별점', '별점 요약'],
      keywords: ['4.6과 별 다섯 개', '반쯤 찬 별', '괄호 안 리뷰 수', '읽기만 하는 별점'],
      use: '여럿이 매긴 평균을 짧게 보일 때. 한 사람의 별점(후기 카드 머리)처럼 별만 보일 때는 별만(layout=stars); 읽을 때는 점수만 읽힌다.',
      diff: {
        'star-rating': '누를 수 없다. 평균을 보인다',
        'rating-distribution': '평균 하나만 보인다',
      },
      props: { layout: ['inline', 'summary', 'stars'] },
      labels: { inline: '한 줄', summary: '리뷰 수 글로', 'layout.stars': '별만' },
      parts: { 점수: 'score', 별: 'stars', 수: 'count' },
      tokens: ['color/ink', 'color/ink-3', 'color/line-control', 'type/label', 'type/small'],
      render: (p) => shown(4.6, 128, p),
      stage: () =>
        `<div class="demo-rating-frame" data-ui="rating-sort"><div class="demo-rating-bar"><b>참고 자료</b><button type="button" class="ui-chip" data-type="filter" aria-pressed="false">평점순</button></div><ul class="demo-rating-rows">${(
          [
            ['견본집', 3.8, 24],
            ['구조 상세', 4.6, 128],
            ['식재 목록', 4.1, 57],
          ] as [string, number, number][]
        )
          .map(([t, s, c]) => `<li data-s="${s}"><span>${t}</span>${shown(s, c)}</li>`)
          .join('')}</ul></div>`,
    },
    {
      id: 'rating-distribution',
      ko: '평점 분포',
      en: 'Rating distribution',
      also: ['별점 그래프', '리뷰 요약 막대'],
      keywords: [
        '5점부터 1점까지 막대',
        '점수마다 몇 명인지',
        '가로 막대 다섯 줄',
        '눌러서 그 점수만 보기',
      ],
      use: '평균 뒤에 숨은 고른 정도를 보일 때.',
      diff: { 'rating-display': '점수마다 몇 명인지 보인다' },
      props: { summary: ['false', 'true'] },
      labels: { summary: '평균 함께' },
      parts: { 점수: 'star-count', 막대: 'bar', 수: 'count' },
      tokens: [
        'color/recessed',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'type/display',
        'type/small',
        'space/1',
        'space/2',
        'space/4',
        'radius/s',
        'radius/pill',
        'motion/fast',
      ],
      wide: true,
      render: (p) => distribution(p),
    },
    {
      id: 'thumbs-rating',
      ko: '좋아요 싫어요',
      en: 'Thumbs rating',
      also: ['엄지 평가', '도움이 됐나요'],
      keywords: ['엄지 위 아래', '도움이 됐나요 두 단추', '좋다 싫다 둘 중 하나', '답 아래 엄지'],
      use: '좋다 싫다 둘 중 하나만 빨리 물을 때.',
      diff: { 'like-button': '싫다도 고를 수 있다', 'star-rating': '두 단계뿐' },
      props: { selected: ['none', 'up', 'down'] },
      labels: { selected: '고름', none: '안 고름', up: '좋아요', down: '싫어요' },
      parts: { '위 엄지': 'up', '아래 엄지': 'down' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/line',
        'space/2',
        'size/control',
        'size/hit-touch',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      render: (p) => thumbs(p),
      stage: (p) =>
        `<div class="demo-rating-ask" data-ui="rating-thanks"><b>이 답이 도움이 됐나요?</b>${thumbs(p)}<span class="demo-rating-said" aria-live="polite"></span></div>`,
    },
    {
      id: 'like-button',
      ko: '좋아요 버튼',
      en: 'Like button',
      also: ['하트', '찜', '관심'],
      keywords: ['하트 누르면 채워짐', '옆에 숫자가 하나 늘어남', '마음에 들어요', '찜하기'],
      use: '마음에 든다는 표시를 한 번에 남길 때.',
      diff: { 'thumbs-rating': '싫다는 없다', 'emoji-reactions': '한 가지 마음뿐' },
      props: { pressed: ['false', 'true'], count: ['true', 'false'] },
      labels: { pressed: '누름', count: '수' },
      parts: { 하트: 'icon', 수: 'count' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/label',
        'space/3',
        'size/control-s',
        'size/hit-touch',
        'radius/pill',
        'line/hair',
        'motion/fast',
        'motion/slow',
        'motion/ease',
      ],
      render: (p) => like(p),
      stage: (p) =>
        `<div class="demo-rating-card"><span class="demo-rating-pic">${UI.pic('section')}</span><span class="demo-rating-meta"><b>종단면도</b><span>A-201</span></span>${like(p)}</div>`,
    },
    {
      id: 'emoji-reactions',
      ko: '반응 달기',
      en: 'Reactions',
      also: ['이모지 리액션', '공감', '리액션'],
      keywords: [
        '얼굴 아이콘과 숫자 알약',
        '글 아래 공감 표시',
        '더하기로 반응 고르기',
        '누르면 내 것이 더해짐',
      ],
      use: '말 대신 짧은 마음을 여럿이 남길 때.',
      diff: { 'like-button': '여러 가지 마음을 고른다', chip: '누르면 수가 늘어난다' },
      props: { state: ['default', 'reacted'] },
      labels: { reacted: '내가 누름' },
      parts: { 반응: 'reaction', 수: 'count', 더하기: 'add' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/line',
        'type/small',
        'space/1',
        'space/2',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => reactions(p),
      stage: (p) =>
        `<div class="demo-rating-note"><p><b>김설계</b> 1층 평면도 고친 판 올렸습니다.</p>${reactions(p)}</div>`,
    },
    {
      id: 'nps-scale',
      ko: 'NPS 척도',
      en: 'NPS scale',
      also: ['추천 점수', '0~10 척도', '순추천지수'],
      keywords: [
        '0부터 10까지 숫자 줄',
        '권하고 싶나요',
        '숫자 칸 하나 고르기',
        '양 끝에 아니다 그렇다',
      ],
      use: '남에게 권할 마음을 0~10으로 물을 때.',
      diff: {
        'star-rating': '11칸 숫자, 권할 마음',
        'segmented-control': '보기를 바꾸지 않고 답한다',
      },
      props: { value: ['none', '9', '3'] },
      labels: { value: '고른 수', none: '안 고름' },
      parts: { 칸: 'option', '양 끝 말': 'anchors' },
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
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => nps(p),
      stage: (p) =>
        `<div class="demo-rating-nps"><b>이 도구를 동료에게 권하겠어요?</b>${nps(p)}</div>`,
    },
    {
      id: 'review-card',
      ko: '리뷰 카드',
      en: 'Review card',
      also: ['후기', '사용 후기', '리뷰'],
      keywords: ['이름 날짜 별점과 글', '후기 한 장', '도움이 됨 단추', '더 보기로 펼치는 글'],
      use: '한 사람의 평가와 말을 함께 보일 때.',
      diff: { card: '사람, 별점, 말이 함께 있다' },
      props: { layout: ['full', 'compact'] },
      labels: { full: '전부', compact: '짧게' },
      parts: { 사람: 'author', 날짜: 'date', 별점: 'rating', 글: 'body', 도움: 'helpful' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'type/body',
        'type/label',
        'type/small',
        'space/2',
        'space/3',
        'size/hit-touch',
        'radius/m',
        'radius/pill',
        'line/hair',
      ],
      wide: true,
      render: (p) => review(p),
    },
    {
      id: 'rating-prompt',
      ko: '평가 요청',
      en: 'Rating prompt',
      also: ['리뷰 요청 팝업', '앱 평가 요청', '만족도 묻기'],
      keywords: [
        '일을 마친 뒤 뜨는 별점 창',
        '쓸 만했나요 묻기',
        '나중에 단추',
        '구석에 작게 뜨는 평가',
      ],
      use: '일을 마친 뒤 한 번만 짧게 평가를 청할 때.',
      diff: { 'star-rating': '언제 묻나까지 포함한 창', modal: '화면을 막지 않는다' },
      props: { state: ['asking', 'thanked'] },
      labels: { asking: '묻는 중', thanked: '답함' },
      parts: { 머리: 'context', 물음: 'question', 별점: 'rating', 닫기: 'dismiss' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/ok',
        'type/body',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'space/3',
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
        p.state === 'thanked'
          ? prompt(p)
              .replace(
                '<p class="ui-rating-prompt__thanks" hidden>',
                '<p class="ui-rating-prompt__thanks">',
              )
              .replace('class="ui-star-rating"', 'class="ui-star-rating" hidden')
          : prompt(p),
      stage: (p) =>
        `<div class="demo-rating-frame" data-at="corner" data-ui="rating-prompt-demo"><div class="demo-lines"></div>${prompt(p, true)}<button type="button" class="ui-link demo-rating-again" hidden>다시 묻기</button></div>`,
    },
  ],
};

/* star rating: hover previews up to that star; a press (or arrow keys, via radios) sets it */
UI.part('star-rating', (el) => {
  const list = $$('.ui-star-rating__star', el),
    word = $('.ui-star-rating__word', el);
  const paint = (n: number) => list.forEach((s, i) => s.toggleAttribute('data-on', i < n));
  const set = (n: number) => {
    el.dataset.value = n as any;
    list.forEach((s, i) => {
      s.setAttribute('aria-checked', String(i + 1 === n));
      s.tabIndex = i + 1 === n ? 0 : -1;
    });
    paint(n);
    word.textContent = words[n]!;
    el.dispatchEvent(new CustomEvent('ui-rate', { bubbles: true, detail: n }));
  };
  list.forEach((s, i) => {
    on(s, 'click', () => set(i + 1));
    on(s, 'pointerenter', () => {
      paint(i + 1);
      word.textContent = words[i + 1]!;
    });
  });
  on(el, 'pointerleave', () => {
    const v = Number(el.dataset.value);
    paint(v);
    word.textContent = v ? words[v]! : '골라 주세요';
  });
  on(el, 'keydown', (e) => {
    const v = Number(el.dataset.value) || 1,
      k = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as Record<string, number>)[
        e.key
      ];
    if (!k) return;
    e.preventDefault();
    const n = Math.min(5, Math.max(1, v + k));
    set(n);
    list[n - 1]!.focus();
  });
});

/* sample: the sort chip orders the rows by their average */
UI.part('rating-sort', (el) =>
  on($('.ui-chip', el), 'click', (e) => {
    const chip = e.currentTarget,
      ul = $('ul', el),
      on_ = chip.getAttribute('aria-pressed') !== 'true';
    chip.setAttribute('aria-pressed', String(on_));
    const rows = $$('li', ul);
    if (!el.firstOrder) el.firstOrder = rows.slice();
    ul.append(
      ...(on_ ? rows.sort((a, b) => (b.dataset.s as any) - (a.dataset.s as any)) : el.firstOrder),
    );
  }),
);

/* distribution: a press on a row keeps only that score (a second press lets go) */
UI.part('rating-distribution', (el) =>
  on(el, 'click', (e) => {
    const r = e.target.closest('.ui-rating-distribution__row');
    if (!r) return;
    const was = r.getAttribute('aria-pressed') === 'true';
    $$('.ui-rating-distribution__row', el).forEach((x) =>
      x.setAttribute('aria-pressed', String(x === r && !was)),
    );
    el.toggleAttribute('data-filtered', !was);
  }),
);

/* thumbs: one of the two at most */
UI.part('thumbs-rating', (el) =>
  on(el, 'click', (e) => {
    const b = e.target.closest('.ui-thumbs-rating__btn');
    if (!b) return;
    const was = b.getAttribute('aria-pressed') === 'true';
    $$('.ui-thumbs-rating__btn', el).forEach((x) =>
      x.setAttribute('aria-pressed', String(x === b && !was)),
    );
    el.dispatchEvent(
      new CustomEvent('ui-rate', { bubbles: true, detail: was ? 'none' : b.dataset.k }),
    );
  }),
);
UI.part('rating-thanks', (el) =>
  on(el, 'ui-rate', (e) => {
    $('.demo-rating-said', el).textContent = (
      { up: '고맙습니다', down: '더 나아지겠습니다', none: '' } as Record<string, string>
    )[e.detail]!;
  }),
);

/* like: the heart fills and the count moves by one */
UI.part('like-button', (el) =>
  on(el, 'click', () => {
    const now = el.getAttribute('aria-pressed') !== 'true',
      c = $('.ui-like-button__count', el);
    el.setAttribute('aria-pressed', String(now));
    // the shown digits; plain digits too, as markup drawn before the hidden words had them
    if (c)
      c.innerHTML = UI.countWords(
        Number(($('[aria-hidden]', c) ?? c).textContent) + (now ? 1 : -1),
      );
    el.classList.remove('is-popped');
    void el.offsetWidth;
    if (now) el.classList.add('is-popped');
  }),
);

/* reactions: a press adds or takes back yours; the plus opens a few more faces */
UI.part('emoji-reactions', (el) => {
  const add = $('[data-add]', el),
    pick = $('.ui-emoji-reactions__pick', el);
  const f = UI.float(add, pick, { onOpen: () => $('[role=menuitem]', pick).focus() });
  // a chip that reaches zero leaves; keyboard focus goes on to the next chip, or to the plus
  const drop = (chip: El) => {
    if (chip.contains(document.activeElement))
      ((chip.nextElementSibling?.matches('button') && chip.nextElementSibling) || add).focus();
    chip.remove();
  };
  const flip = (chip: El) => {
    const mine = chip.getAttribute('aria-pressed') !== 'true',
      c = $('.ui-emoji-reactions__count', chip);
    chip.setAttribute('aria-pressed', String(mine));
    if (c) {
      const next = Number(($('[aria-hidden]', c) ?? c).textContent) + (mine ? 1 : -1);
      c.innerHTML = UI.countWords(next);
      if (next === 0) drop(chip);
      return;
    }
    // a chip drawn before the hidden words: a plain count, named by its aria-label
    const n = $('span', chip);
    n.textContent = (Number(n.textContent) + (mine ? 1 : -1)) as any;
    chip.setAttribute('aria-label', `${chip.dataset.t} ${n.textContent}개`);
    if (n.textContent === '0') drop(chip);
  };
  on(add, 'click', f.toggle);
  on(pick, 'keydown', (e) => UI.rove(pick, '[role=menuitem]', e));
  on(el, 'click', (e) => {
    const chip = e.target.closest('.ui-emoji-reactions__chip:not([data-add])');
    if (chip) return flip(chip);
    const it = e.target.closest('[role=menuitem]');
    if (!it) return;
    f.close(true);
    const have = $(`.ui-emoji-reactions__chip[data-g="${it.dataset.g}"]`, el);
    if (have) {
      if (have.getAttribute('aria-pressed') !== 'true') flip(have);
      return;
    }
    add.parentElement!.insertAdjacentHTML(
      'beforebegin',
      reaction(it.dataset.g, it.dataset.t, 1, true),
    );
  });
});

/* nps: after a pick, the anchors give way to the score's group */
UI.part('nps-scale', (el) =>
  on(el, 'ui-pick', (e) => {
    const n = Number(e.detail.textContent),
      ends = el.parentElement!.querySelector('.ui-nps-scale__ends') as El;
    ends.dataset.picked = n >= 9 ? '권하는 쪽' : n >= 7 ? '중간' : '권하지 않는 쪽';
  }),
);

/* review card: more opens the whole text; helpful counts you once */
UI.part('review-card', (el) =>
  on(el, 'click', (e) => {
    if (e.target.closest('.ui-review-card__more')) {
      const open = el.toggleAttribute('data-expanded');
      e.target.textContent = open ? '접기' : '더 보기';
    }
    const h = e.target.closest('.ui-review-card__help');
    if (h) {
      const now = h.getAttribute('aria-pressed') !== 'true',
        c = $('.ui-review-card__count', h);
      h.setAttribute('aria-pressed', String(now));
      if (c)
        c.innerHTML = UI.countWords(
          Number(($('[aria-hidden]', c) ?? c).textContent) + (now ? 1 : -1),
        );
      else {
        // a card drawn before the hidden words: a plain count
        const n = $('span', h);
        n.textContent = (Number(n.textContent) + (now ? 1 : -1)) as any;
      }
    }
  }),
);

/* prompt: a star thanks and the card leaves soon after; the cross puts it off */
UI.part('rating-prompt', (el) => {
  on(el, 'ui-rate', () => {
    $('.ui-star-rating', el).hidden = true;
    $('.ui-rating-prompt__title', el).hidden = true;
    $('.ui-rating-prompt__thanks', el).hidden = false;
    el.dataset.state = 'thanked';
  });
  on($('.ui-rating-prompt__close', el), 'click', () =>
    el.dispatchEvent(new CustomEvent('ui-dismiss', { bubbles: true })),
  );
});
UI.part('rating-prompt-demo', (el) => {
  const again = $('.demo-rating-again', el),
    card = $('.ui-rating-prompt', el),
    first = card.outerHTML;
  on(el, 'ui-dismiss', () => {
    $('.ui-rating-prompt', el).classList.add('is-leaving');
    setTimeout(() => {
      $('.ui-rating-prompt', el).hidden = true;
      again.hidden = false;
      again.focus();
    }, 120);
  });
  on(again, 'click', () => {
    $('.ui-rating-prompt', el).outerHTML = first;
    UI.init(el);
    again.hidden = true;
  });
});
