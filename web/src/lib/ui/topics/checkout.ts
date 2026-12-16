/* Topic: 구매와 결제 (Checkout). Registry and behaviour; the look is in checkout.css.
   The goods are neutral office things (a print, a board, a book) and every price is canned.
   Icons defined here, prefixed so that they cannot collide: checkout-bank, checkout-phone, checkout-ticket. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, pic, $, $$, on } = UI;
const btn = UI.button;
const won = (n: unknown) => Number(n).toLocaleString('ko-KR') + '원';

UI.icons({
  'checkout-bank':
    '<path d="m3 9 9-6 9 6Z"/><path d="M6 12v6"/><path d="M12 12v6"/><path d="M18 12v6"/><path d="M3 21h18"/>',
  'checkout-phone': '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M11 18h2"/>',
  'checkout-ticket':
    '<path d="M3 6h18v3.5a2.5 2.5 0 0 0 0 5V18H3v-3.5a2.5 2.5 0 0 0 0-5Z"/><path d="M14 6v2"/><path d="M14 11v2"/><path d="M14 16v2"/>',
});

/* product pictures are plain grey boxes (UI.pic) */
const goods = {
  print: { name: '도면 출력 A1', price: 12000, pic: () => pic('plan') },
  board: { name: '폼보드 A2', price: 4000, pic: () => pic() },
  book: { name: '재료 도감', price: 24000, pic: () => pic() },
};

/* ---------- markup ---------- */

const productCard = (p = {}, g = goods.print) => {
  const v = { status: 'default', saved: 'false', state: 'default', ...p };
  const flag = { sale: '할인', 'sold-out': '품절' }[v.status];
  return `<article ${attrs('product-card', v)} data-ui="product-card"><span class="ui-product-card__pic">${g.pic()}${flag ? `<span class="ui-product-card__flag">${flag}</span>` : ''}</span><span class="ui-product-card__body"><a href="#" class="ui-product-card__name">${g.name}</a><span class="ui-product-card__price">${v.status === 'sale' ? '<em>20%</em>' : ''}<b>${won(g.price)}</b></span></span><button type="button" class="ui-product-card__save" aria-pressed="${v.saved}" aria-label="${g.name} 찜하기">${icon('heart')}</button></article>`;
};

/* an option is [value, price or colour role, unavailable] */
const sizes = [
  ['A3', 2500],
  ['A2', 4000],
  ['A1', 6500],
  ['A0', 0, true],
];
const colors = [
  ['흰색', 'surface'],
  ['회색', 'edge'],
  ['검정', 'ink'],
  ['빨강', 'accent', true],
];
const optionPicker = (p = {}, picked = 0) => {
  const v = { type: 'size', state: 'default', ...p },
    color = v.type === 'color';
  return `<div ${attrs('option-picker', v)} role="radiogroup" aria-label="${color ? '색' : '크기'}" data-ui="option-picker">${(color
    ? colors
    : sizes
  )
    .map(([name, x, gone], i) => {
      const off = gone || (i === 1 && v.state === 'unavailable'),
        on_ = i === picked && !off;
      const forced =
        i === 1 && (v.state === 'hover' || v.state === 'focus') ? ` data-state="${v.state}"` : '';
      return `<button type="button" role="radio" data-value="${name}"${color ? ` style="--_c:var(--color-${x})" aria-label="${name}${off ? ' (품절)' : ''}"` : ` data-price="${x}"${off ? ` aria-label="${name} (품절)"` : ''}`} aria-checked="${on_}" tabindex="${on_ ? 0 : -1}"${off ? ' aria-disabled="true"' : ''}${forced}>${color ? '' : name}</button>`;
    })
    .join('')}</div>`;
};

const addToCart = (p = {}) => {
  const v = { state: 'default', ...p },
    off = v.state === 'disabled';
  return `<div ${attrs('add-to-cart', v)} data-ui="add-to-cart"><button type="button" class="ui-button ui-add-to-cart__button" data-variant="primary" data-size="m" data-icon="start"${v.state === 'hover' ? ' data-state="hover"' : ''}${off ? ' data-state="disabled" disabled' : ''}>${icon('cart')}${off ? '품절' : '담기'}</button><div class="ui-number-stepper ui-add-to-cart__qty"><button type="button" aria-label="하나 빼기">${icon('trash')}</button><input readonly value="1" aria-label="담은 수량"><button type="button" aria-label="하나 더 담기">${icon('plus')}</button></div></div>`;
};

const qty = (cls: string, n: number, label: string, off?: boolean) =>
  `<div class="ui-number-stepper ${cls}" data-ui="number-stepper" data-min="1" data-max="9"${off ? ' data-state="disabled"' : ''}><button type="button" aria-label="하나 줄이기"${off ? ' disabled' : ''}>${icon('minus', 's')}</button><input inputmode="numeric" value="${n}" aria-label="${label}"${off ? ' disabled' : ''}><button type="button" aria-label="하나 늘리기"${off ? ' disabled' : ''}>${icon('plus', 's')}</button></div>`;
const cartItem = (p = {}, g = goods.print, n = 1) => {
  const v = { state: 'default', ...p },
    gone = v.state === 'sold-out';
  return `<div ${attrs('cart-item', v)} data-ui="cart-item" data-price="${g.price}"><span class="ui-cart-item__pic">${g.pic()}</span><span class="ui-cart-item__body"><b class="ui-cart-item__name">${g.name}</b><output class="ui-cart-item__price">${gone ? '품절' : won(g.price * n)}</output></span>${qty('ui-cart-item__qty', n, `${g.name} 수량`, gone)}<button type="button" class="ui-cart-item__remove" aria-label="${g.name} 빼기">${icon('close', 's')}</button><span class="ui-cart-item__undo"><span>${g.name}을 뺐습니다</span><button type="button">되돌리기</button></span></div>`;
};

/* shipping is free from 30,000원; a coupon takes 10% off the goods */
const SHIP = 3000,
  FREE_FROM = 30000;
const bill = (goodsSum: number, discount: boolean) => {
  const ship = goodsSum >= FREE_FROM || goodsSum === 0 ? 0 : SHIP,
    off = discount ? Math.round(goodsSum * 0.1) : 0;
  return { goods: goodsSum, ship, off, total: goodsSum + ship - off };
};
const priceSummary = (p = {}, goodsSum = 24000) => {
  const v = { discount: 'false', shipping: 'paid', ...p };
  const b = bill(
    v.shipping === 'free' ? Math.max(goodsSum, 36000) : goodsSum,
    v.discount === 'true',
  );
  return `<dl ${attrs('price-summary', v)} data-ui="price-summary"><div data-row="goods"><dt>상품 금액</dt><dd>${won(b.goods)}</dd></div><div data-row="shipping"><dt>배송비</dt><dd>${b.ship ? won(b.ship) : '무료'}</dd></div><div data-row="discount"><dt>쿠폰 할인</dt><dd>-${won(b.off)}</dd></div><div class="ui-price-summary__total" data-row="total"><dt>결제 금액</dt><dd aria-live="polite">${won(b.total)}</dd></div></dl>`;
};

const CODE = 'WELCOME10';
const couponField = (p = {}) => {
  const v = { state: 'default', ...p },
    id = UI.uid('coupon'),
    err = v.state === 'error';
  return `<div ${attrs('coupon-field', v)} data-ui="coupon-field" data-code="${CODE}"><label class="ui-label" for="${id}">쿠폰 코드</label><div class="ui-coupon-field__row"><input class="ui-input" id="${id}" type="text" placeholder="코드 넣기" autocomplete="off" spellcheck="false"${err ? ' value="SPRING" aria-invalid="true"' : ''}><button type="button" class="ui-button">적용</button></div><div class="ui-coupon-field__applied">${icon('checkout-ticket')}<b>${CODE}</b><span>10% 할인</span><button type="button" aria-label="쿠폰 빼기">${icon('close', 's')}</button></div><span class="ui-help" aria-live="polite"${err ? ' data-tone="error"' : ''}>${err ? icon('alert', 's') + '쓸 수 없는 코드입니다' : v.state === 'applied' ? icon('check', 's') + '10% 할인을 적용했습니다' : `견본 코드 ${CODE}`}</span></div>`;
};

const stepNames: [string, string][] = [
  ['cart', '장바구니'],
  ['shipping', '배송'],
  ['payment', '결제'],
  ['done', '완료'],
];
const stepStatus = (i: number, at: number) =>
  i < at || at === stepNames.length - 1 ? 'done' : i === at ? 'current' : 'todo';
const checkoutSteps = (p = {}) => {
  const v = { current: 'cart', ...p },
    at = stepNames.findIndex((s) => s[0] === v.current);
  return `<ol ${attrs('checkout-steps', v)} data-ui="checkout-steps">${stepNames
    .map(([id, ko], i) => {
      const st = stepStatus(i, at);
      return `<li data-step="${id}" data-status="${st}"><button type="button" class="ui-checkout-steps__step"${i === at ? ' aria-current="step"' : ''}${st === 'todo' ? ' disabled' : ''}><span class="ui-checkout-steps__mark"><i>${i + 1}</i>${icon('check', 's')}</span><span class="ui-checkout-steps__label">${ko}</span></button></li>`;
    })
    .join('')}</ol>`;
};
const setStep = (el: El, id: string) => {
  const at = stepNames.findIndex((s) => s[0] === id);
  if (at < 0) return;
  el.dataset.current = id;
  $$('li', el).forEach((li, i) => {
    const st = stepStatus(i, at),
      b = $('button', li);
    li.dataset.status = st;
    b.disabled = st === 'todo';
    i === at ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current');
  });
};

const methods: Record<string, [string, string, string]> = {
  card: ['카드', 'card', '일시불'],
  transfer: ['계좌이체', 'checkout-bank', '입금 확인 뒤 처리'],
  'easy-pay': ['간편결제', 'checkout-phone', '앱에서 승인'],
};
const paymentMethod = (p = {}, name = UI.uid('pay')) => {
  const v = { type: 'card', selected: 'false', state: 'default', ...p },
    [ko, glyph, meta] = methods[v.type]!,
    off = v.state === 'disabled';
  return `<label ${attrs('payment-method', v)}><input type="radio" name="${name}" value="${v.type}"${v.selected === 'true' ? ' checked' : ''}${off ? ' disabled' : ''}><span class="ui-payment-method__dot"></span>${icon(glyph)}<span class="ui-payment-method__name">${ko}</span><span class="ui-payment-method__meta">${off ? '점검 중' : meta}</span></label>`;
};

const orderConfirmation = (p = {}) => {
  const v = { status: 'received', ...p },
    wait = v.status === 'awaiting-payment';
  return `<section ${attrs('order-confirmation', v)} data-ui="order-confirmation" aria-label="주문 결과"><span class="ui-order-confirmation__mark">${icon(wait ? 'clock' : 'check')}</span><h3 class="ui-order-confirmation__title">${wait ? '입금을 기다리고 있습니다' : '주문이 접수되었습니다'}</h3><p class="ui-order-confirmation__no">주문 번호<b>2612-0412</b><button type="button" aria-label="주문 번호 복사">${icon('copy', 's')}</button></p></section>`;
};

/* ---------- registry ---------- */

export const checkout: Topic = {
  id: 'checkout',
  ko: '구매와 결제',
  en: 'Checkout',
  group: 'screens',
  note: '고르고, 담고, 값을 치르는 화면의 부품',
  items: [
    {
      id: 'product-card',
      ko: '상품 카드',
      en: 'Product card',
      also: ['프로덕트 카드', '상품 썸네일', '상품 타일'],
      keywords: [
        '그림 밑에 이름과 값',
        '하트가 붙은 상품 상자',
        '쇼핑몰 상품 한 칸',
        '찜하기 하트',
        '할인 딱지',
      ],
      use: '상품 하나를 그림, 이름, 값으로 보일 때.',
      diff: { card: '값과 찜하기가 붙는다', 'cart-item': '담기 전, 고르는 단계' },
      props: {
        status: ['default', 'sale', 'sold-out'],
        saved: ['false', 'true'],
        state: ['default', 'hover'],
      },
      labels: { saved: '찜', sale: '할인', 'sold-out': '품절', false: '안 함', true: '찜함' },
      parts: {
        그림: 'picture',
        이름: 'name',
        값: 'price',
        할인율: 'discount-rate',
        딱지: 'flag',
        찜하기: 'save-toggle',
      },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/focus',
        'type/small',
        'space/1',
        'space/2',
        'radius/s',
        'radius/m',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      render: (p) => productCard(p),
      stage: () =>
        `<div class="demo-checkout-grid">${productCard({ status: 'sale' }, goods.print)}${productCard({ saved: 'true' }, goods.book)}</div>`,
    },
    {
      id: 'option-picker',
      ko: '옵션 선택',
      en: 'Option picker',
      also: ['옵션 칩', '배리언트 셀렉터', '사이즈 선택', '색상 선택'],
      keywords: [
        '크기 고르는 네모들',
        '색깔 동그라미',
        '품절은 빗금',
        '사이즈 버튼',
        '하나만 검게 고른 칸',
      ],
      use: '크기나 색처럼 상품의 값을 고를 때.',
      diff: {
        'segmented-control': '보기가 아니라 상품 값을 고른다',
        select: '전부 펼쳐 놓고 품절도 보인다',
      },
      props: { type: ['size', 'color'], state: ['default', 'hover', 'focus', 'unavailable'] },
      labels: { size: '크기', color: '색', unavailable: '품절' },
      parts: {
        값: 'option',
        '색 견본': 'swatch',
        '고른 표시': 'selection-ring',
        '품절 표시': 'unavailable-strike',
      },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/ink-4',
        'color/line',
        'type/label',
        'space/1',
        'space/2',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'radius/pill',
        'line/hair',
        'line/strong',
        'motion/fast',
      ],
      render: (p) => optionPicker(p, 0),
      stage: () =>
        `<div class="demo-checkout-stack" data-ui="checkout-options-demo"><p class="demo-checkout-pick"><b>폼보드</b><span aria-live="polite">A2 · 흰색</span><output>${won(4000)}</output></p><div class="demo-checkout-optrow"><span class="ui-label">크기</span>${optionPicker({ type: 'size' }, 1)}</div><div class="demo-checkout-optrow"><span class="ui-label">색</span>${optionPicker({ type: 'color' }, 0)}</div></div>`,
    },
    {
      id: 'add-to-cart',
      ko: '장바구니 담기',
      en: 'Add to cart',
      also: ['담기 버튼', '카트 버튼', '장바구니 버튼'],
      keywords: [
        '담기 누르면 수량으로 바뀜',
        '카트 아이콘 버튼',
        '장바구니 숫자가 올라감',
        '빼기 더하기로 바뀌는 버튼',
      ],
      use: '상품을 담고, 담은 자리에서 수량을 바꿀 때.',
      diff: {
        'number-stepper': '처음엔 버튼, 담으면 수량이 된다',
        button: '누른 뒤에도 수량으로 남는다',
      },
      props: { state: ['default', 'hover', 'added', 'disabled'] },
      labels: { added: '담은 뒤', disabled: '품절' },
      parts: {
        '담기 버튼': 'button',
        수량: 'quantity-stepper',
        '빼기 (하나일 땐 지우기)': 'decrease-or-remove',
        더하기: 'increase',
      },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/line',
        'type/body',
        'type/input-touch',
        'size/control',
        'radius/s',
        'line/hair',
        'motion/slow',
      ],
      render: (p) => addToCart(p),
      stage: () =>
        `<div class="demo-screen" data-ui="checkout-cart-demo"><div class="demo-checkout-bar"><span>${icon('chevron-left', 's')}재료</span><span class="ui-badge-anchor"><button type="button" class="ui-button" data-variant="ghost" data-size="s" data-icon="only" aria-label="장바구니 비어 있음">${icon('cart')}</button><span class="ui-badge demo-checkout-count" data-type="count" hidden>0</span></span></div><div class="demo-lines"></div><div class="demo-checkout-buy"><span><b>${goods.board.name}</b><i>${won(goods.board.price)}</i></span>${addToCart()}</div></div>`,
    },
    {
      id: 'cart-item',
      ko: '장바구니 항목',
      en: 'Cart item',
      also: ['카트 아이템', '담은 상품', '장바구니 줄'],
      keywords: [
        '담은 물건 한 줄',
        '작은 그림 옆에 수량과 엑스',
        '수량 바꾸면 값이 바뀜',
        '빼고 되돌리기',
      ],
      use: '담은 상품의 수량을 바꾸거나 뺄 때.',
      diff: { 'product-card': '담은 뒤라 수량과 빼기가 있다', list: '줄마다 수량과 값이 있다' },
      props: { state: ['default', 'removed', 'sold-out'] },
      labels: { removed: '뺀 뒤', 'sold-out': '품절' },
      parts: {
        그림: 'thumbnail',
        이름: 'name',
        '줄 금액': 'line-price',
        수량: 'quantity-stepper',
        빼기: 'remove',
        되돌리기: 'undo',
      },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/label',
        'space/1',
        'space/2',
        'size/control-s',
        'radius/s',
        'line/hair',
        'motion/slow',
      ],
      wide: true,
      render: (p) => cartItem(p),
      stage: () =>
        `<ul class="demo-checkout-cart"><li>${cartItem({}, goods.print, 1)}</li><li>${cartItem({}, goods.board, 2)}</li></ul>`,
    },
    {
      id: 'price-summary',
      ko: '결제 금액',
      en: 'Price summary',
      also: ['주문 요약', '오더 서머리', '금액 합계', '합계 표'],
      keywords: ['상품 금액 배송비 합계', '맨 아래 굵은 총액', '값을 더한 표', '할인이 빠진 금액'],
      use: '치를 값이 어떻게 더해졌는지 보일 때.',
      diff: {
        'receipt-summary': '치르기 전에 보는 합계',
        table: '더해서 맨 아래 한 값으로 모인다',
      },
      props: { discount: ['false', 'true'], shipping: ['paid', 'free'] },
      labels: { discount: '할인', shipping: '배송비', paid: '받음', free: '무료' },
      parts: {
        '상품 금액': 'subtotal',
        배송비: 'shipping',
        할인: 'discount',
        '결제 금액': 'total',
      },
      tokens: [
        'color/ink',
        'color/ink-3',
        'color/line',
        'type/body',
        'space/1',
        'space/3',
        'line/hair',
        'motion/slow',
      ],
      wide: true,
      render: (p) => priceSummary(p),
      stage: () =>
        `<div class="demo-checkout-stack" style="gap:0.375rem" data-ui="checkout-sum-demo" data-price="${goods.print.price}"><div class="demo-checkout-sumhead"><span>도면 출력<i>${won(goods.print.price)}</i></span>${qty('demo-checkout-qty', 2, '도면 출력 수량')}</div>${priceSummary({}, goods.print.price * 2)}</div>`,
    },
    {
      id: 'coupon-field',
      ko: '쿠폰 입력',
      en: 'Coupon field',
      also: ['프로모션 코드', '할인 코드', '쿠폰 코드'],
      keywords: ['코드 넣고 적용 누르기', '할인 코드 칸', '틀리면 빨간 글씨', '적용된 쿠폰 딱지'],
      use: '할인 코드를 받아 맞는지 바로 알릴 때.',
      diff: {
        'text-field': '적용 버튼과 결과가 붙는다',
        'inline-error': '맞으면 쿠폰 표시로 바뀐다',
      },
      props: { state: ['default', 'error', 'applied'] },
      labels: { applied: '적용됨' },
      parts: {
        라벨: 'label',
        '코드 칸': 'code-input',
        적용: 'apply-button',
        '적용된 쿠폰': 'applied-coupon',
        '결과 글': 'message',
      },
      tokens: [
        'color/ground-2',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'color/ok',
        'type/label',
        'type/tracking',
        'font/sans',
        'font/mono',
        'space/1',
        'space/2',
        'space/3',
        'size/control',
        'radius/s',
        'line/hair',
        'motion/slow',
      ],
      wide: true,
      render: (p) => couponField(p),
    },
    {
      id: 'checkout-steps',
      ko: '결제 단계',
      en: 'Checkout steps',
      also: ['주문 단계', '체크아웃 스텝', '결제 진행 표시'],
      keywords: [
        '장바구니 배송 결제 완료',
        '동그라미 숫자가 줄로 이어짐',
        '지금 어디까지 왔는지',
        '끝난 단계는 체크',
      ],
      use: '결제 흐름에서 지금 어디인지 보일 때.',
      diff: {
        'step-indicator': '결제 흐름 전용, 단계에 이름이 있다',
        'number-stepper': '수가 아니라 순서를 보인다',
      },
      props: { current: ['cart', 'shipping', 'payment', 'done'] },
      labels: {
        current: '지금 단계',
        cart: '장바구니',
        shipping: '배송',
        payment: '결제',
        done: '완료',
      },
      parts: { 단계: 'step', '숫자와 체크': 'mark', 이름: 'label', '잇는 선': 'connector' },
      tokens: [
        'color/surface',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/cta',
        'color/on-cta',
        'type/label',
        'type/small',
        'space/1',
        'radius/s',
        'radius/pill',
        'line/hair',
      ],
      wide: true,
      render: (p) => checkoutSteps(p),
      stage: () =>
        `<div class="demo-checkout-stack" data-ui="checkout-flow-demo">${checkoutSteps({ current: 'shipping' })}<div class="demo-checkout-flownav">${btn({ size: 's', label: '이전' })}<span aria-live="polite">배송지 입력</span>${btn({ variant: 'primary', size: 's', label: '다음' })}</div></div>`,
    },
    {
      id: 'payment-method',
      ko: '결제 수단',
      en: 'Payment method',
      also: ['결제 방법', '페이먼트 메서드', '결제 수단 선택'],
      keywords: [
        '카드 계좌이체 간편결제',
        '줄을 눌러 하나 고르기',
        '아이콘 달린 라디오 줄',
        '고른 줄만 테두리가 진함',
      ],
      use: '값을 치를 방법 하나를 고를 때.',
      diff: {
        radio: '줄 전체를 누르고 아이콘이 있다',
        'segmented-control': '세로로 쌓이고 설명이 붙는다',
      },
      props: {
        type: ['card', 'transfer', 'easy-pay'],
        selected: ['false', 'true'],
        state: ['default', 'hover', 'focus', 'disabled'],
      },
      labels: {
        card: '카드',
        transfer: '계좌이체',
        'easy-pay': '간편결제',
        false: '안 고름',
        true: '고름',
        disabled: '쓸 수 없음',
      },
      parts: { '고른 표시': 'radio-dot', 아이콘: 'icon', 이름: 'name', 곁글: 'meta' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/selected',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'color/line-control',
        'color/cta',
        'color/focus',
        'type/small',
        'space/3',
        'size/row',
        'size/hit-touch',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => paymentMethod(p),
      stage: () => {
        const n = UI.uid('pay');
        return `<div class="ui-payment-method-group" role="radiogroup" aria-label="결제 수단">${paymentMethod({ type: 'card', selected: 'true' }, n)}${paymentMethod({ type: 'transfer' }, n)}</div>`;
      },
    },
    {
      id: 'order-confirmation',
      ko: '주문 완료',
      en: 'Order confirmation',
      also: ['주문 접수', '결제 완료 안내', '오더 컨펌'],
      keywords: [
        '주문이 접수되었습니다',
        '체크 표시와 주문 번호',
        '다 샀다는 안내',
        '번호를 복사하는 작은 상자',
      ],
      use: '주문이 들어갔음을 번호와 함께 알릴 때.',
      diff: {
        'success-screen': '주문 번호를 함께 준다',
        'receipt-summary': '금액 내역은 싣지 않는다',
        toast: '사라지지 않고 남는다',
      },
      props: { status: ['received', 'awaiting-payment'] },
      labels: { received: '접수', 'awaiting-payment': '입금 대기' },
      parts: { 표시: 'mark', 제목: 'title', '주문 번호': 'order-number', 복사: 'copy' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/ink',
        'color/ink-3',
        'color/line',
        'color/ok',
        'color/info',
        'type/title',
        'type/label',
        'font/mono',
        'space/1',
        'space/3',
        'radius/s',
        'radius/m',
        'radius/pill',
        'line/hair',
      ],
      wide: true,
      render: (p) => orderConfirmation(p),
    },
  ],
};

/* ---------- behaviour ---------- */

const said = (el: El, name: string, detail?: any) =>
  el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
const bump = (el: El) => {
  el.removeAttribute('data-bump');
  void el.offsetWidth;
  el.setAttribute('data-bump', '');
};

/* product-card: the heart saves and unsaves */
UI.part('product-card', (el) => {
  const save = $('.ui-product-card__save', el);
  on(save, 'click', () => {
    const now = save.getAttribute('aria-pressed') !== 'true';
    save.setAttribute('aria-pressed', String(now));
    el.dataset.saved = String(now);
    said(el, 'ui-save', now);
  });
});

/* option-picker: one of the [role=radio] buttons is picked; an unavailable one cannot be */
UI.part('option-picker', (el) => {
  const list = () => $$('[role=radio]', el),
    ok = (b: El) => b.getAttribute('aria-disabled') !== 'true';
  const pick = (b: El, focus?: boolean) => {
    if (!ok(b)) return said(el, 'ui-unavailable', b);
    list().forEach((x) => {
      const s = x === b;
      x.setAttribute('aria-checked', String(s));
      x.tabIndex = s ? 0 : -1;
    });
    if (focus) b.focus();
    el.dataset.value = b.dataset.value;
    said(el, 'ui-pick', b);
  };
  on(el, 'click', (e) => {
    const b = e.target.closest('[role=radio]');
    if (b) pick(b);
  });
  on(el, 'keydown', (e) => {
    const k = (
        { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
      )[e.key],
      able = list().filter(ok),
      i = able.indexOf(document.activeElement as El);
    if (!k || i < 0) return;
    e.preventDefault();
    pick(able[(i + k + able.length) % able.length]!, true);
  });
});

/* add-to-cart: the button becomes a quantity; taking the last one away brings the button back */
UI.part('add-to-cart', (el) => {
  const b = $('.ui-add-to-cart__button', el),
    box = $('.ui-add-to-cart__qty', el),
    [minus, plus] = $$('button', box) as [El, El],
    input = $('input', box);
  const max = +el.dataset.max! || 9;
  let n = el.dataset.state === 'added' ? +input.value || 1 : 0;
  const show = () => {
    if (el.dataset.state !== 'disabled') el.dataset.state = n ? 'added' : 'default';
    input.value = n || 1;
    minus.innerHTML = icon(n > 1 ? 'minus' : 'trash');
    minus.setAttribute('aria-label', n > 1 ? '하나 빼기' : '장바구니에서 빼기');
    plus.disabled = n >= max;
  };
  const set = (v: number, focus?: El | null) => {
    n = Math.max(0, Math.min(max, v));
    show();
    if (focus) focus.focus();
    said(el, 'ui-change', n);
  };
  on(b, 'click', () => set(1, plus));
  on(plus, 'click', () => set(n + 1));
  on(minus, 'click', () => set(n - 1, n - 1 ? null : b));
  show();
});

/* cart-item: the quantity sets the line price; the cross removes the row and leaves a way back */
UI.part('cart-item', (el) => {
  const price = +el.dataset.price! || 0,
    out = $('.ui-cart-item__price', el),
    input = $('.ui-cart-item__qty input', el);
  const sync = () => {
    if (el.dataset.state === 'sold-out') return;
    const n = +input.value || 1;
    out.textContent = won(price * n);
    said(el, 'ui-change', { qty: el.dataset.state === 'removed' ? 0 : n, price });
  };
  /* the shared stepper has already changed the number when this runs */
  on(el, 'click', (e) => {
    if (e.target.closest('.ui-cart-item__remove')) {
      el.dataset.state = 'removed';
      sync();
      $('.ui-cart-item__undo button', el).focus();
    } else if (e.target.closest('.ui-cart-item__undo button')) {
      el.dataset.state = 'default';
      sync();
      $('.ui-cart-item__remove', el).focus();
    } else if (e.target.closest('.ui-cart-item__qty')) sync();
  });
  on(input, 'change', sync);
  on(input, 'keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') setTimeout(sync);
  });
});

/* price-summary: el.dispatchEvent(new CustomEvent('ui-price', { detail: { goods, discount } })) recomputes it */
UI.part('price-summary', (el) => {
  const cell = (row: string) => $(`[data-row="${row}"] dd`, el);
  on(el, 'ui-price', (e) => {
    const b = bill(+e.detail.goods || 0, !!e.detail.discount);
    el.dataset.discount = String(!!e.detail.discount);
    el.dataset.shipping = b.ship ? 'paid' : 'free';
    cell('goods').textContent = won(b.goods);
    cell('shipping').textContent = b.ship ? won(b.ship) : '무료';
    cell('discount').textContent = '-' + won(b.off);
    const total = cell('total');
    if (total.textContent !== won(b.total)) {
      total.textContent = won(b.total);
      bump(total);
    }
  });
});

/* coupon-field: the code in data-code works, anything else is told so under the field */
UI.part('coupon-field', (el) => {
  const input = $('input', el),
    apply = $('.ui-coupon-field__row button', el),
    remove = $('.ui-coupon-field__applied button', el),
    help = $('.ui-help', el);
  const code = (el.dataset.code || '').toUpperCase();
  const say = (state: string, text: string, glyph?: string) => {
    el.dataset.state = state;
    help.innerHTML = (glyph ? icon(glyph, 's') : '') + text;
    state === 'error' ? help.setAttribute('data-tone', 'error') : help.removeAttribute('data-tone');
    input.setAttribute('aria-invalid', String(state === 'error'));
  };
  const tryCode = () => {
    const v = input.value.trim().toUpperCase();
    if (!v) {
      say('error', '코드를 넣어 주세요', 'alert');
      return input.focus();
    }
    if (v !== code) {
      say('error', '쓸 수 없는 코드입니다', 'alert');
      input.focus();
      return input.select();
    }
    say('applied', '10% 할인을 적용했습니다', 'check');
    remove.focus();
    said(el, 'ui-coupon', true);
  };
  on(apply, 'click', tryCode);
  on(input, 'keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      tryCode();
    }
  });
  on(input, 'input', () => {
    if (el.dataset.state === 'error') say('default', `견본 코드 ${code}`);
  });
  on(remove, 'click', () => {
    input.value = '';
    say('default', `견본 코드 ${code}`);
    input.focus();
    said(el, 'ui-coupon', false);
  });
});

/* checkout-steps: a finished step can be pressed to go back to it */
UI.part('checkout-steps', (el) => {
  on(el, 'click', (e) => {
    const li = e.target.closest('li[data-status="done"]');
    if (!li || !el.contains(li)) return;
    setStep(el, li.dataset.step);
    $('button', li).focus();
    said(el, 'ui-step', li.dataset.step);
  });
});

/* order-confirmation: the small button copies the order number */
UI.part('order-confirmation', (el) => {
  const b = $('.ui-order-confirmation__no button', el),
    no = $('.ui-order-confirmation__no b', el);
  if (!b) return;
  on(b, 'click', () => {
    try {
      if (navigator.clipboard) navigator.clipboard.writeText(no.textContent!).catch(() => {});
    } catch (err) {
      /* not allowed here */
    }
    b.innerHTML = icon('check', 's');
    setTimeout(() => {
      b.innerHTML = icon('copy', 's');
    }, 1200);
    UI.toast('주문 번호를 복사했습니다', { type: 'success' });
  });
});

/* ---------- sample-only behaviour ---------- */

/* the line above the two pickers says what is picked and what it costs */
UI.part('checkout-options-demo', (el) => {
  const text = $('.demo-checkout-pick span', el),
    out = $('.demo-checkout-pick output', el);
  const [size, color] = $$('.ui-option-picker', el);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const show = () => {
    const s = $('[aria-checked="true"]', size),
      c = $('[aria-checked="true"]', color);
    text.removeAttribute('data-tone');
    text.textContent = `${s.dataset.value} · ${c.dataset.value}`;
    out.textContent = won(s.dataset.price);
  };
  on(el, 'ui-pick', () => {
    clearTimeout(timer);
    show();
  });
  on(el, 'ui-unavailable', (e) => {
    clearTimeout(timer);
    text.dataset.tone = 'error';
    text.textContent = `${e.detail.dataset.value}은 품절입니다`;
    timer = setTimeout(show, 1600);
  });
});

/* the cart button in the bar counts what the buy bar holds */
UI.part('checkout-cart-demo', (el) => {
  const badge = $('.demo-checkout-count', el),
    cart = $('.ui-badge-anchor button', el);
  on(el, 'ui-change', (e) => {
    const n = e.detail;
    badge.hidden = !n;
    badge.textContent = n;
    cart.setAttribute('aria-label', n ? `장바구니 ${n}개` : '장바구니 비어 있음');
    if (n) bump(badge);
  });
});

/* the quantity above the summary changes the goods total */
UI.part('checkout-sum-demo', (el) => {
  const input = $('.demo-checkout-qty input', el),
    sum = $('.ui-price-summary', el),
    price = +el.dataset.price!;
  const sync = () =>
    sum.dispatchEvent(
      new CustomEvent('ui-price', { detail: { goods: price * (+input.value || 1) } }),
    );
  on($('.demo-checkout-qty', el), 'click', sync);
  on(input, 'change', sync);
  on(input, 'keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') setTimeout(sync);
  });
});

/* 이전 and 다음 walk through the steps */
UI.part('checkout-flow-demo', (el) => {
  const steps = $('.ui-checkout-steps', el),
    [prev, next] = $$('.demo-checkout-flownav button', el) as [El, El],
    text = $('.demo-checkout-flownav span', el);
  const titles: Record<string, string> = {
    cart: '장바구니 확인',
    shipping: '배송지 입력',
    payment: '결제 수단 선택',
    done: '주문 완료',
  };
  const show = () => {
    const at = stepNames.findIndex((s) => s[0] === steps.dataset.current);
    text.textContent = titles[steps.dataset.current!]!;
    prev.disabled = at === 0;
    prev.dataset.state = at === 0 ? 'disabled' : 'default';
    next.textContent = at === stepNames.length - 1 ? '처음으로' : '다음';
  };
  const go = (d: number) => {
    const at = stepNames.findIndex((s) => s[0] === steps.dataset.current);
    setStep(steps, stepNames[d > 0 && at === stepNames.length - 1 ? 0 : Math.max(0, at + d)]![0]);
    show();
  };
  on(prev, 'click', () => go(-1));
  on(next, 'click', () => go(1));
  on(el, 'ui-step', show);
  show();
});
