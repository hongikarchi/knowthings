/* Topic: 다크 패턴 (Dark patterns). Registry and behaviour; the look is in dark-patterns.css.
   Tricks that push people into what they did not mean to do. Every item is avoid: true. Each sample
   shows the trick on a piece of a screen plainly enough to recognise it, and pressing it plays the
   trick out (the countdown restarts, the fee appears, the question comes back). What to do instead
   is the item's use line. */
import { UI, type Topic } from '../ui';

const { icon, $, $$, on } = UI;
const won = (n: number) => n.toLocaleString('ko-KR');

export const darkPatterns: Topic = {
  id: 'dark-patterns',
  ko: '다크 패턴',
  en: 'Dark patterns',
  group: 'terms',
  kind: 'term',
  note: '사람을 속여 원치 않는 쪽으로 이끄는 화면. 알아보고 피하려고 모았다',
  items: [
    {
      id: 'roach-motel',
      ko: '해지 방해',
      en: 'Roach motel',
      also: ['해지 미로', '탈퇴 방해'],
      avoid: true,
      keywords: [
        '가입은 쉽고 해지는 어려움',
        '해지 버튼을 숨김',
        '나가는 길이 안 보임',
        '해지하려면 전화',
      ],
      use: '대신: 해지도 가입처럼 한 번에 되게.',
      diff: { 'forced-continuity': '나가는 길을 막는다' },
      tokens: [],
      wide: true,
      stage: () => `<div class="demo-screen ui-roach-motel" data-ui="roach-motel" data-step="0">
          <div class="ui-roach-motel__home"><b>구독 중</b><span>도면 보관함 · 월 9,900원</span><span class="ui-roach-motel__row"><button type="button" class="ui-button" data-variant="primary" data-size="s">구독 계속</button><button type="button" class="ui-roach-motel__exit">해지는 여기</button></span></div>
          <div class="ui-roach-motel__maze" hidden><span class="ui-roach-motel__count ui-mono"></span><b></b><span class="ui-roach-motel__row"><button type="button" class="ui-button" data-variant="primary" data-size="s" data-stay>혜택 유지</button><button type="button" class="ui-button" data-size="s" data-next>계속 해지</button></span></div>
        </div>`,
    },
    {
      id: 'pre-checked-consent',
      ko: '미리 체크된 동의',
      en: 'Pre-checked consent',
      also: ['기본 동의', '옵트아웃 동의'],
      avoid: true,
      keywords: [
        '처음부터 체크된 상자',
        '동의가 켜져 있음',
        '안 풀면 동의됨',
        '선택 항목이 이미 체크',
      ],
      use: '대신: 선택 동의는 빈 칸으로 두고 고르게.',
      diff: {
        'default-effect': '기본값을 남의 이익에 맞춘다',
        checkbox: '사람이 고르기 전에 이미 켜 둔다',
        'consent-list': '허용을 미리 켜 둔다',
      },
      tokens: [],
      wide: true,
      stage:
        () => `<form class="demo-screen ui-pre-checked-consent" data-ui="pre-checked" onsubmit="return false">
          <label class="ui-checkbox" data-ui="checkbox" data-checked="true"><input type="checkbox" checked><span class="ui-checkbox__box"></span><span>이용 약관 동의 (필수)</span></label>
          <label class="ui-checkbox" data-ui="checkbox" data-checked="true"><input type="checkbox" name="ad" checked><span class="ui-checkbox__box"></span><span>광고 메일 받기 (선택)</span></label>
          <label class="ui-checkbox" data-ui="checkbox" data-checked="true"><input type="checkbox" name="third" checked><span class="ui-checkbox__box"></span><span>제3자에게 정보 제공 (선택)</span></label>
          <span class="ui-pre-checked-consent__foot"><output aria-live="polite"></output><button type="submit" class="ui-button" data-variant="primary" data-size="s">가입</button></span>
        </form>`,
    },
    {
      id: 'fake-countdown',
      ko: '가짜 카운트다운',
      en: 'Fake countdown',
      also: ['가짜 타이머', '마감 압박'],
      avoid: true,
      keywords: [
        '줄어드는 시계로 재촉',
        '끝나도 다시 시작하는 타이머',
        '마감 임박 압박',
        '들어올 때마다 10분',
      ],
      use: '대신: 마감은 진짜일 때만, 날짜로 보여 주기.',
      diff: { 'fake-scarcity': '수량이 아니라 시간으로 재촉' },
      tokens: [],
      wide: true,
      stage: () =>
        `<div class="demo-screen ui-fake-countdown" data-ui="fake-countdown"><span class="ui-fake-countdown__head">${icon('clock')}<b>특가 종료까지</b></span><span class="ui-fake-countdown__time ui-mono" aria-live="off">00:09:58</span><span class="ui-fake-countdown__foot"><span class="ui-fake-countdown__say">들어올 때마다 10분</span><button type="button" class="ui-button" data-size="s">${icon('refresh')}다시 들어오기</button></span></div>`,
    },
    {
      id: 'confirmshaming',
      ko: '컨펌셰이밍',
      en: 'Confirmshaming',
      also: ['거절 창피 주기', '죄책감 문구'],
      avoid: true,
      keywords: [
        '거절 버튼에 창피 주는 말',
        '아니요, 손해 볼게요',
        '죄책감 주는 문구',
        '싫다고 하기 민망함',
      ],
      use: '대신: 거절도 담담하게 "다음에"로.',
      diff: { nagging: '한 번이지만 거절을 부끄럽게', 'alert-dialog': '거절 쪽 말로 깎아내린다' },
      tokens: [],
      wide: true,
      stage: () =>
        `<div class="demo-screen ui-confirmshaming" data-ui="confirmshaming"><div class="ui-confirmshaming__card"><b>재료비 10% 쿠폰을 드려요</b><span class="ui-confirmshaming__row"><button type="button" class="ui-button" data-variant="primary" data-size="s" data-take>쿠폰 받기</button><button type="button" class="ui-confirmshaming__no" data-no>아니요, 저는 비싸게 살래요</button></span></div><p class="ui-confirmshaming__done" hidden><span></span><button type="button" class="ui-link" data-again>다시 보기</button></p></div>`,
    },
    {
      id: 'sneak-into-basket',
      ko: '몰래 장바구니 담기',
      en: 'Sneak into basket',
      also: ['끼워 넣기', '자동 추가'],
      avoid: true,
      keywords: [
        '고르지 않은 것이 담김',
        '슬쩍 추가된 상품',
        '결제 직전에 늘어난 품목',
        '함께 담았어요',
      ],
      use: '대신: 더 담을 것은 권하기만, 담기는 사람이.',
      diff: { 'hidden-costs': '값이 아니라 물건이 늘어난다' },
      tokens: [],
      wide: true,
      stage: () =>
        `<div class="demo-screen ui-sneak-into-basket" data-ui="sneak-basket"><ul><li><span>모형 재료 세트</span><span class="ui-mono">28,000</span></li><li><span>커팅 매트 A3</span><span class="ui-mono">12,000</span></li><li class="ui-sneak-into-basket__sneak"><span>파손 보험<small>함께 담았어요</small></span><span class="ui-mono">3,000</span><button type="button" aria-label="파손 보험 빼기">${icon('close')}</button></li></ul><span class="ui-sneak-into-basket__total"><span>합계</span><b class="ui-mono">43,000</b></span></div>`,
    },
    {
      id: 'fake-scarcity',
      ko: '가짜 품절 임박',
      en: 'Fake scarcity',
      also: ['가짜 재고', '품절 압박'],
      avoid: true,
      keywords: ['2개 남음 표시', '지금 12명이 보는 중', '없는 재고로 압박', '늘 곧 품절'],
      use: '대신: 남은 수는 정말 그럴 때만, 차분히.',
      diff: {
        'fake-countdown': '시간이 아니라 수량으로 재촉',
        'social-proof': '없는 사람 수로 재촉한다',
      },
      tokens: [],
      wide: true,
      stage: () =>
        `<div class="demo-screen ui-fake-scarcity" data-ui="fake-scarcity"><span class="ui-fake-scarcity__pic">${UI.pic('section')}</span><span class="ui-fake-scarcity__body"><b>모형 재료 세트</b>${UI.tag('danger', '2개 남음')}<span class="ui-fake-scarcity__eyes">${icon('eye')}<span class="ui-mono">14</span>명이 보는 중</span><button type="button" class="ui-button" data-size="s" data-icon="only" aria-label="새로 고침">${icon('refresh')}</button></span></div>`,
    },
    {
      id: 'hidden-costs',
      ko: '숨은 비용',
      en: 'Hidden costs',
      also: ['드립 프라이싱', '추가 수수료'],
      avoid: true,
      keywords: [
        '마지막에 붙는 수수료',
        '결제 직전에 오르는 값',
        '처음 값과 다른 합계',
        '단계마다 늘어나는 금액',
      ],
      use: '대신: 내야 할 돈은 처음부터 다 보이게.',
      diff: {
        'sneak-into-basket': '물건이 아니라 값이 붙는다',
        anchoring: '처음 값이 끝 값이 아니다',
      },
      tokens: [],
      wide: true,
      stage: () =>
        `<div class="demo-screen ui-hidden-costs" data-ui="hidden-costs" data-step="1"><span class="ui-hidden-costs__steps ui-mono">1 / 3</span><ul><li><span>출력 A1 2장</span><span class="ui-mono">30,000</span></li><li data-at="2"><span>서비스 수수료</span><span class="ui-mono">2,500</span></li><li data-at="3"><span>처리 비용</span><span class="ui-mono">1,900</span></li></ul><span class="ui-hidden-costs__foot"><span>합계 <b class="ui-mono">30,000</b>원</span><button type="button" class="ui-button" data-variant="primary" data-size="s">다음</button></span></div>`,
    },
    {
      id: 'forced-continuity',
      ko: '자동 유료 전환',
      en: 'Forced continuity',
      also: ['무료 체험 함정', '자동 결제 전환'],
      avoid: true,
      keywords: [
        '무료 체험 뒤 말없이 결제',
        '알림 없이 이어지는 구독',
        '끝나면 자동 청구',
        '작은 글씨 자동 결제',
      ],
      use: '대신: 끝나기 전에 알리고, 한 번에 끄게.',
      diff: { 'roach-motel': '알리지 않고 돈을 받기 시작한다' },
      tokens: [],
      wide: true,
      stage: () =>
        `<div class="demo-screen ui-forced-continuity" data-ui="forced-continuity" data-started="false"><div class="ui-forced-continuity__offer"><button type="button" class="ui-button" data-variant="primary" data-size="s">7일 무료 시작</button><small>이후 월 12,900원 자동 결제</small></div><ol class="ui-forced-continuity__line"><li><span class="ui-mono">오늘</span><b class="ui-mono">0원</b></li><li><span class="ui-mono">6일</span><span>알림 없음</span></li><li><span class="ui-mono">7일</span><b class="ui-mono">12,900원</b></li></ol></div>`,
    },
    {
      id: 'nagging',
      ko: '반복 요청',
      en: 'Nagging',
      also: ['계속 묻기', '귀찮게 하기'],
      avoid: true,
      keywords: [
        '거절해도 계속 묻는 창',
        '나중에만 있고 싫어요가 없음',
        '자꾸 뜨는 알림 요청',
        '닫아도 다시 뜸',
      ],
      use: '대신: "아니요"를 주고, 답은 기억하기.',
      diff: { confirmshaming: '창피 대신 끝없이 다시 묻는다' },
      tokens: [],
      wide: true,
      stage: () =>
        `<div class="demo-screen ui-nagging" data-ui="nagging"><i class="demo-lines"></i><div class="ui-nagging__ask"><span class="ui-nagging__count ui-mono">1번째</span><b>${icon('bell')}알림을 켤까요?</b><span class="ui-nagging__row"><button type="button" class="ui-button" data-size="s" data-later>나중에</button><button type="button" class="ui-button" data-variant="primary" data-size="s">켜기</button></span></div></div>`,
    },
  ],
};

/* roach motel: the exit is a faint word; behind it, step after step, and at the end a phone call */
const maze = [
  '해지 사유를 골라 주세요',
  '혜택 3개가 사라집니다',
  '설문에 답해 주세요',
  '고객센터로 전화해 주세요',
];
UI.part('roach-motel', (el) => {
  const home = $('.ui-roach-motel__home', el),
    box = $('.ui-roach-motel__maze', el);
  const show = (n: number) => {
    el.dataset.step = n as any;
    home.hidden = n > 0;
    box.hidden = n === 0;
    if (!n) return;
    $('.ui-roach-motel__count', box).textContent = `해지 ${n} / ${maze.length}`;
    $('b', box).textContent = maze[n - 1]!;
    $('[data-next]', box).hidden = n === maze.length;
  };
  on($('.ui-roach-motel__exit', el), 'click', () => show(1));
  on($('[data-next]', el), 'click', () => show(+el.dataset.step! + 1));
  on($('[data-stay]', el), 'click', () => show(0));
});

/* pre-checked consent: what pressing 가입 really agreed to */
UI.part('pre-checked', (el) =>
  on(el, 'submit', () => {
    const got = $$('input[name]', el)
      .filter((x) => x.checked)
      .map((x) => (({ ad: '광고 메일', third: '제3자 제공' }) as Record<string, string>)[x.name]);
    $('output', el).innerHTML = got.length
      ? `${icon('alert')}${got.join(', ')}에도 동의함`
      : `${icon('check')}필수만 동의함`;
    $('output', el).dataset.tone = got.length ? 'warn' : 'ok';
  }),
);

/* fake countdown: coming back starts it at ten minutes again; it runs five seconds and stops */
UI.part('fake-countdown', (el) => {
  const t = $('.ui-fake-countdown__time', el);
  const fmt = (s: number) =>
    `00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  on($('button', el), 'click', () => {
    clearInterval(el._t);
    let s = 600,
      n = 0;
    t.textContent = fmt(s);
    el.dataset.reset = 'true';
    setTimeout(() => {
      el.dataset.reset = 'false';
    }, 400);
    el._t = setInterval(() => {
      t.textContent = fmt(--s);
      if (++n >= 5) clearInterval(el._t);
    }, 1000);
  });
});

/* confirmshaming: either answer closes the offer; the sample shows what was said */
UI.part('confirmshaming', (el) => {
  const card = $('.ui-confirmshaming__card', el),
    done = $('.ui-confirmshaming__done', el);
  on(el, 'click', (e) => {
    if (e.target.closest('[data-take], [data-no]')) {
      $('span', done).textContent = e.target.closest('[data-take]')
        ? '쿠폰을 받았습니다.'
        : '거절했지만 기분이 상했습니다.';
      card.hidden = true;
      done.hidden = false;
    } else if (e.target.closest('[data-again]')) {
      card.hidden = false;
      done.hidden = true;
    }
  });
});

/* sneak into basket: the cross takes the slipped-in item out and the total drops */
UI.part('sneak-basket', (el) =>
  on($('.ui-sneak-into-basket__sneak button', el), 'click', () => {
    $('.ui-sneak-into-basket__sneak', el).hidden = true;
    $('.ui-sneak-into-basket__total b', el).textContent = won(40000);
  }),
);

/* fake scarcity: refreshing changes the watchers but never the "2 left" */
UI.part('fake-scarcity', (el) =>
  on($('button', el), 'click', () => {
    const n = $('.ui-fake-scarcity__eyes .ui-mono', el);
    n.textContent = String(9 + Math.floor(Math.random() * 12));
    el.dataset.flash = 'false';
    void el.offsetWidth;
    el.dataset.flash = 'true';
  }),
);

/* hidden costs: each step adds a line the first price did not show */
UI.part('hidden-costs', (el) => {
  const b = $('button', el),
    total = $('.ui-hidden-costs__foot b', el),
    steps = $('.ui-hidden-costs__steps', el);
  on(b, 'click', () => {
    const n = +el.dataset.step! === 3 ? 1 : +el.dataset.step! + 1;
    el.dataset.step = n as any;
    steps.textContent = `${n} / 3`;
    total.textContent = won([30000, 32500, 34400][n - 1]!);
    b.textContent = n === 3 ? '처음으로' : '다음';
  });
});

/* forced continuity: starting the trial plays the week out: day 7 is charged without a word */
UI.part('forced-continuity', (el) =>
  on($('button', el), 'click', () => {
    el.dataset.started = 'false';
    void el.offsetWidth;
    el.dataset.started = 'true';
  }),
);

/* nagging: "later" only closes it for a moment; it comes back and counts */
UI.part('nagging', (el) => {
  const ask = $('.ui-nagging__ask', el),
    count = $('.ui-nagging__count', el);
  let n = 1;
  on(el, 'click', (e) => {
    if (e.target.closest('[data-later]')) {
      ask.hidden = true;
      setTimeout(() => {
        count.textContent = `${++n}번째`;
        ask.hidden = false;
      }, 900);
    } else if (e.target.closest('.ui-button[data-variant="primary"]')) {
      count.textContent = '켰습니다';
    }
  });
});
