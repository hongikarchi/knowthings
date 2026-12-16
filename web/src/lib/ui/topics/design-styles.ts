/* Topic: 디자인 스타일 (Design styles). Registry and behaviour; the look is in design-styles.css.
   Names of whole visual styles. Each sample is one small card (a light with its switch) drawn in that
   foreign style on purpose, inside a hairline frame of the catalogue's own look. The switch works,
   and how it reacts to a press is part of the style (a ripple, a dent, a hard shadow that closes). */
import { UI, type Topic } from '../ui';

const { icon, $, on } = UI;

/* the same little card in every style: a name, a value and a switch */
const card = (
  id: string,
  extra = '',
) => `<div class="demo-ds" data-style="${id}"><div class="ui-${id}"${extra}>
      <span class="ui-${id}__head"><b>거실 조명</b><span class="ui-${id}__val">70%</span></span>
      <button type="button" class="ui-${id}__btn" data-toggle aria-pressed="false" data-ui="design-styles-press">${icon('sun')}<span>켜기</span></button>
    </div></div>`;

export const designStyles: Topic = {
  id: 'design-styles',
  ko: '디자인 스타일',
  en: 'Design styles',
  group: 'terms',
  kind: 'term',
  note: '화면 전체의 겉모양을 부르는 이름',
  items: [
    {
      id: 'flat-design',
      ko: '플랫 디자인',
      en: 'Flat design',
      also: ['플랫', '플랫 UI'],
      keywords: ['그림자 없는 납작한 화면', '단색 면', '입체감 없음', '선명한 색 덩어리'],
      use: '입체 없이 색 면만으로 화면을 짤 때.',
      diff: { 'material-design': '그림자로 높이를 주지 않는다', minimalism: '색 면이 강하다' },
      tokens: [],
      wide: true,
      stage: () => card('flat-design'),
    },
    {
      id: 'material-design',
      ko: '머티리얼 디자인',
      en: 'Material design',
      also: ['머티리얼', '구글 머티리얼'],
      keywords: [
        '종이가 겹친 듯한 그림자',
        '떠 있는 둥근 단추',
        '누르면 물결',
        '높이에 따라 그림자',
      ],
      use: '층의 높이를 그림자로 읽히게 할 때.',
      diff: { 'flat-design': '그림자로 높이를 준다', neumorphism: '바탕과 다른 색의 판이 뜬다' },
      tokens: [],
      wide: true,
      stage: () => card('material-design'),
    },
    {
      id: 'skeuomorphism',
      ko: '스큐어모피즘',
      en: 'Skeuomorphism',
      also: ['스큐어', '실사풍 UI'],
      keywords: [
        '진짜 물건처럼 그림',
        '가죽과 나무 질감',
        '실제 단추 같은 입체',
        '반짝이는 금속 스위치',
      ],
      use: '실제 물건을 본떠 쓰는 법을 짐작게 할 때.',
      diff: { neumorphism: '재질과 질감까지 본뜬다', 'flat-design': '반대로 질감을 다 뺐다' },
      tokens: [],
      wide: true,
      stage: () => card('skeuomorphism'),
    },
    {
      id: 'neumorphism',
      ko: '뉴모피즘',
      en: 'Neumorphism',
      also: ['소프트 UI', '뉴 스큐어모피즘'],
      keywords: [
        '바탕에서 볼록 솟은 단추',
        '같은 색에 빛과 그림자',
        '말랑한 플라스틱 느낌',
        '누르면 쏙 들어감',
      ],
      use: '바탕과 같은 색으로 볼록, 오목을 보일 때.',
      diff: { claymorphism: '바탕과 한 몸이다', skeuomorphism: '재질 없이 빛만 쓴다' },
      tokens: [],
      wide: true,
      stage: () => card('neumorphism'),
    },
    {
      id: 'glassmorphism',
      ko: '글래스모피즘',
      en: 'Glassmorphism',
      also: ['글래스 UI', '프로스티드 글래스'],
      keywords: ['뿌연 유리판', '뒤가 비치는 반투명', '흐린 유리 카드', '색 덩어리 위 유리'],
      use: '뒤 그림 위에 흐린 유리판을 얹을 때.',
      diff: { neumorphism: '판이 반투명하고 뒤가 흐리다' },
      tokens: [],
      wide: true,
      stage: () =>
        `<div class="demo-ds" data-style="glassmorphism" data-ui="design-styles-glass"><i class="ui-glassmorphism__blob" data-n="1"></i><i class="ui-glassmorphism__blob" data-n="2"></i><i class="ui-glassmorphism__blob" data-n="3"></i>${card(
          'glassmorphism',
        )
          .replace(/^<div class="demo-ds" data-style="glassmorphism">/, '')
          .replace(/<\/div>$/, '')}</div>`,
    },
    {
      id: 'claymorphism',
      ko: '클레이모피즘',
      en: 'Claymorphism',
      also: ['클레이 UI'],
      keywords: ['찰흙처럼 통통함', '둥글고 말랑한 입체', '풍선 같은 카드', '파스텔 색 덩어리'],
      use: '친근하고 통통한 느낌의 판을 띄울 때.',
      diff: { neumorphism: '바탕 위에 떠 있고 색이 있다' },
      tokens: [],
      wide: true,
      stage: () => card('claymorphism'),
    },
    {
      id: 'brutalism',
      ko: '브루탈리즘',
      en: 'Brutalism',
      also: ['네오 브루탈리즘', '브루탈'],
      keywords: ['굵은 검은 테두리', '거칠고 날것', '딱딱한 그림자', '원색 바탕에 고딕'],
      use: '거칠고 눈에 띄는 날것의 화면을 만들 때.',
      diff: { 'flat-design': '굵은 테와 딱딱한 그림자', minimalism: '꾸밈을 오히려 드러낸다' },
      tokens: [],
      wide: true,
      stage: () => card('brutalism'),
    },
    {
      id: 'minimalism',
      ko: '미니멀리즘',
      en: 'Minimalism',
      also: ['미니멀', '미니멀 디자인'],
      keywords: ['여백이 많음', '꼭 필요한 것만', '장식 없는 화면', '가는 글자와 선 하나'],
      use: '꼭 필요한 것만 남기고 여백으로 짤 때.',
      diff: { 'flat-design': '색 면도 거의 없다', brutalism: '꾸밈을 빼서 조용하다' },
      tokens: [],
      wide: true,
      stage: () => card('minimalism'),
    },
    {
      id: 'bento-style',
      ko: '벤토 스타일',
      en: 'Bento style',
      also: ['벤토 UI', '벤토 박스 디자인'],
      keywords: [
        '도시락 칸처럼 나눈 소개 화면',
        '둥근 네모 타일 모음',
        '칸마다 다른 내용',
        '큰 숫자가 든 칸',
      ],
      use: '여러 장점을 둥근 칸에 나눠 소개할 때.',
      diff: { 'bento-grid': '배치가 아니라 겉모양', 'grid-view': '칸마다 크기와 색이 다르다' },
      tokens: [],
      wide: true,
      stage: () => `<div class="demo-ds" data-style="bento-style"><div class="ui-bento-style">
          <button type="button" class="ui-bento-style__tile" data-k="big" data-toggle aria-pressed="false" data-ui="design-styles-press"><b>70%</b><span>거실 조명</span></button>
          <span class="ui-bento-style__tile" data-k="dark">${icon('sun')}<span>자동</span></span>
          <span class="ui-bento-style__tile" data-k="tint"><b>3</b><span>방</span></span>
          <span class="ui-bento-style__tile" data-k="wide"><span>오늘 4시간</span></span>
        </div></div>`,
    },
  ],
};

/* design-styles-press: the switch says what it does; material draws a ripple from the press point */
UI.part('design-styles-press', (el) =>
  on(el, 'click', (e) => {
    const word = $('span', el);
    if (word && !el.closest('.ui-bento-style'))
      word.textContent =
        el.getAttribute('aria-pressed') === 'true'
          ? '켜기'
          : '끄기'; /* behaviours.ts flips aria-pressed after this runs */
    if (!el.closest('.ui-material-design')) return;
    const r = el.getBoundingClientRect(),
      d = Math.max(r.width, r.height) * 2;
    const w = document.createElement('i');
    w.className = 'ui-material-design__ripple';
    Object.assign(w.style, {
      width: d + 'px',
      height: d + 'px',
      left: (e.clientX || r.left + r.width / 2) - r.left - d / 2 + 'px',
      top: (e.clientY || r.top + r.height / 2) - r.top - d / 2 + 'px',
    });
    el.append(w);
    setTimeout(() => w.remove(), 600);
  }),
);

/* glass: any press in the frame moves the shapes behind the glass, so the blur shows */
UI.part('design-styles-glass', (el) =>
  on(el, 'click', (e) => {
    el.dataset.shift = String(el.dataset.shift !== 'true');
  }),
);
