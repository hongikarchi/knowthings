/* Topic: 제스처 (Gestures). Registry and behaviour; the look is in gestures.css.
   What a finger does on a touch screen. Every sample is a piece of a phone that answers the real
   pointer (finger, pen or mouse); a grey ring shows where the finger is, and the line beside the
   phone says what was recognised and why (how long, how far). Each gesture also has its keyboard or
   button way, because a gesture is never the only way to do a thing. */
import { UI, type Topic, type El } from '../ui';

const { icon, pic, $, $$, on } = UI;

/* a phone piece with a touch ring, and the line that reports what happened */
const phone = (id: string, name: string, hint: string, inner: string) =>
  `<div class="demo-gs" data-ui="gs-${id}"><div class="demo-phone demo-gs__phone" data-edge="top">${inner}<i class="demo-gs__touch" hidden></i></div><p class="demo-gs__say"><b>${name}</b><span data-say aria-live="polite">${hint}</span></p></div>`;
const say = (el: El, html: string) => {
  $('[data-say]', el).innerHTML = html;
};
const sec = (ms: number) => `<span class="ui-mono">${(ms / 1000).toFixed(2)}초</span>`;
const px = (n: number) => `<span class="ui-mono">${Math.round(Math.abs(n))}px</span>`;

const ring = (ph: El, e: any, show: boolean, hold?: boolean) => {
  const r = $('.demo-gs__touch', ph),
    b = ph.getBoundingClientRect();
  r.hidden = !show;
  r.toggleAttribute('data-hold', !!hold);
  if (show) {
    r.style.left = `${e.clientX - b.left}px`;
    r.style.top = `${e.clientY - b.top}px`;
  }
};

/* where a finger went down, and the handlers a gesture sample gives to track */
type Stroke = { x: number; y: number; t: number; id: number; hold?: boolean };
interface Handlers {
  accept?: (e: any) => boolean;
  reject?: (e: any) => void;
  down?: (s: Stroke, e: any) => void;
  move?: (dx: number, dy: number, s: Stroke, e: any) => void;
  up?: (dx: number, dy: number, dt: number, s: Stroke, cancel: boolean) => void;
}

/* one-finger tracking with pointer capture; buttons inside keep their own clicks */
const track = (surface: El, ph: El, h: Handlers) => {
  let s: Stroke | null = null;
  on(surface, 'pointerdown', (e) => {
    if (
      (e.pointerType === 'mouse' && e.button !== 0) ||
      e.target.closest('button:not([data-gs-self])')
    )
      return;
    if (h.accept && !h.accept(e)) {
      h.reject && h.reject(e);
      return;
    }
    s = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    surface.setPointerCapture(e.pointerId);
    ring(ph, e, true);
    h.down && h.down(s, e);
  });
  on(surface, 'pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    ring(ph, e, true, s.hold);
    h.move && h.move(e.clientX - s.x, e.clientY - s.y, s, e);
  });
  const end = (e: any) => {
    if (!s || e.pointerId !== s.id) return;
    const st = s;
    s = null;
    ring(ph, e, false);
    h.up &&
      h.up(
        e.clientX - st.x,
        e.clientY - st.y,
        performance.now() - st.t,
        st,
        e.type === 'pointercancel',
      );
  };
  on(surface, 'pointerup', end);
  on(surface, 'pointercancel', end);
};

const sheets = ['배치도', '1층 평면도', '단면도', '입면도'];

export const gestures: Topic = {
  id: 'gestures',
  ko: '제스처',
  en: 'Gestures',
  group: 'terms',
  kind: 'term',
  note: '손가락으로 화면에 하는 동작을 부르는 말',
  items: [
    {
      id: 'tap',
      ko: '탭',
      en: 'Tap',
      also: ['터치', '한 번 누르기', '클릭'],
      keywords: ['한 번 톡 누름', '손가락으로 누르기', '마우스 클릭에 해당', '짧게 눌렀다 뗌'],
      use: '고르고 여는 기본 동작. 짧게, 제자리에서 누른다.',
      diff: { 'long-press': '0.5초 안에 뗀다', 'double-tap': '한 번만 누른다' },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'tap',
          '탭',
          '줄 하나를 짧게 눌러 보세요',
          `<div class="ui-tap"><ul class="demo-gs-rows">${sheets
            .slice(0, 3)
            .map((t) => `<li><button type="button" data-gs-self>${icon('file')}${t}</button></li>`)
            .join(
              '',
            )}</ul><div class="demo-gs-page" hidden><header><button type="button" aria-label="뒤로">${icon('chevron-left')}</button><b data-title></b></header>${pic('plan')}</div></div>`,
        ),
    },
    {
      id: 'long-press',
      ko: '길게 누르기',
      en: 'Long press',
      also: ['롱 프레스', '꾹 누르기', '길게 탭'],
      keywords: ['꾹 누르고 있기', '누르고 있으면 메뉴', '오래 누름', '0.5초 넘게 누름'],
      use: '그 항목에 할 수 있는 일을 꺼낼 때. 오른쪽 단추나 메뉴 키로도 같은 메뉴가 열려야 한다.',
      diff: {
        tap: '0.5초 넘게 누르고 있는다',
        drag: '움직이지 않는다',
        kebab: '숨은 메뉴를 손으로 꺼낸다',
      },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'long',
          '길게 누르기',
          '사진을 꾹 누르고 있어 보세요',
          `<div class="ui-long-press"><button type="button" class="demo-gs-card" data-gs-self aria-label="현장 사진, 길게 누르면 메뉴">${pic('site')}<span>현장 사진</span></button><div class="demo-gs-menu" role="menu" hidden>${(
            [
              ['copy', '복사'],
              ['share', '공유'],
              ['trash', '지우기'],
            ] as [string, string][]
          )
            .map(
              ([g, t]) =>
                `<button type="button" class="ui-opt" role="menuitem">${icon(g)}${t}</button>`,
            )
            .join('')}</div></div>`,
        ),
    },
    {
      id: 'swipe',
      ko: '스와이프',
      en: 'Swipe',
      also: ['쓸어 넘기기', '밀기', '플릭'],
      keywords: ['옆으로 쓸어 넘김', '손가락으로 밀기', '카드 넘기기', '빠르게 튕기면 넘어감'],
      use: '같은 높이의 장을 옆으로 넘길 때. 화살표 단추나 키로도 넘길 수 있게 둔다.',
      diff: {
        drag: '놓으면 한 장씩 자리에 붙는다',
        'swipe-to-delete': '장을 넘긴다',
        carousel: '그 동작의 이름',
      },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'swipe',
          '스와이프',
          '사진을 옆으로 밀어 보세요',
          `<div class="ui-swipe" tabindex="0" role="region" aria-label="사진 넘기기, 화살표 키로도 넘김"><div class="ui-swipe__track">${[
            ['site', '배치'],
            ['plan', '평면'],
            ['section', '단면'],
          ]
            .map(([g, t]) => `<figure>${pic(g)}<figcaption>${t}</figcaption></figure>`)
            .join(
              '',
            )}</div><span class="ui-swipe__dots" aria-hidden="true"><i data-on></i><i></i><i></i></span></div>`,
        ),
    },
    {
      id: 'swipe-to-delete',
      ko: '밀어서 삭제',
      en: 'Swipe to delete',
      also: ['스와이프 삭제', '밀어서 지우기', '스와이프 액션'],
      keywords: [
        '줄을 왼쪽으로 밀면 삭제',
        '밀면 나오는 지우기 단추',
        '메일 지우는 동작',
        '끝까지 밀면 바로 지움',
      ],
      use: '목록에서 한 줄을 빠르게 지울 때. 되돌리기를 함께 둔다.',
      diff: { swipe: '한 줄만 밀려 뒤의 단추가 보인다', kebab: '메뉴 없이 바로 지운다' },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'swd',
          '밀어서 삭제',
          '줄을 왼쪽으로 밀어 보세요',
          `<ul class="ui-swipe-to-delete">${sheets
            .slice(0, 3)
            .map(
              (t) =>
                `<li><button type="button" class="ui-swipe-to-delete__act" tabindex="-1">${icon('trash')}지우기</button><div class="ui-swipe-to-delete__face" tabindex="0" aria-label="${t}, Delete 키로 지우기">${icon('mail')}<span>${t} 보냄</span></div></li>`,
            )
            .join('')}</ul>`,
        ),
    },
    {
      id: 'drag',
      ko: '드래그',
      en: 'Drag',
      also: ['끌기', '끌어 놓기', '드래그 앤 드롭'],
      keywords: ['잡고 끌기', '끌어서 옮김', '순서 바꾸기', '들려 올라온 줄'],
      use: '항목을 옮기거나 순서를 바꿀 때. 키보드로도 옮길 수 있게 둔다.',
      diff: { swipe: '놓은 자리에 남는다', 'long-press': '누른 채 움직인다' },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'drag',
          '드래그',
          '줄을 잡고 위아래로 끌어 보세요',
          `<ol class="ui-drag">${sheets.map((t) => `<li tabindex="0" aria-label="${t}, Alt와 화살표로 옮기기">${icon('grip')}<span>${t}</span></li>`).join('')}</ol>`,
        ),
    },
    {
      id: 'pinch',
      ko: '핀치',
      en: 'Pinch',
      also: ['핀치 줌', '두 손가락 확대', '오므리기'],
      keywords: ['두 손가락으로 벌림', '오므려 축소', '사진 확대', '벌린 만큼 커짐'],
      use: '그림이나 지도를 크게 볼 때. 확대 단추나 키를 함께 둔다.',
      diff: { 'double-tap': '벌린 만큼 커진다', 'zoom-transition': '손가락이 배율을 정한다' },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'pinch',
          '핀치',
          '두 손가락으로 벌려 보세요. 마우스는 Ctrl+휠',
          `<div class="ui-pinch" tabindex="0" role="img" aria-label="평면도, +와 - 키로 확대"><span class="ui-pinch__pic">${pic('plan')}</span><span class="ui-pinch__zoom ui-mono" data-z>1.0×</span></div>`,
        ),
    },
    {
      id: 'double-tap',
      ko: '더블 탭',
      en: 'Double tap',
      also: ['두 번 누르기', '더블 클릭', '톡톡'],
      keywords: ['두 번 톡톡', '두 번 눌러 확대', '두 번 눌러 좋아요', '빠르게 연달아 두 번'],
      use: '사진에 좋아요를 하거나 한 번에 확대할 때. 같은 일을 하는 단추를 함께 둔다.',
      diff: { tap: '0.3초 안에 두 번', pinch: '배율을 고르지 않는다' },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'double',
          '더블 탭',
          '사진을 빠르게 두 번 눌러 보세요',
          `<div class="ui-double-tap"><span class="ui-double-tap__pic">${pic('section')}</span><button type="button" class="ui-double-tap__like" aria-pressed="false">${icon('heart')}<span class="ui-vh">좋아요</span><span class="ui-mono" data-n>${UI.countWords(0)}</span></button></div>`,
        ),
    },
    {
      id: 'pull-to-refresh',
      ko: '당겨서 새로고침',
      en: 'Pull to refresh',
      also: ['풀 투 리프레시', '당겨서 갱신', '아래로 당기기'],
      keywords: [
        '아래로 당겼다 놓기',
        '당기면 빙글 돌고 새 내용',
        '목록 맨 위에서 당김',
        '놓으면 새로고침 글자',
      ],
      use: '목록 맨 위에서 새 항목을 바로 받아 볼 때. 새로고침 단추도 함께 둔다.',
      diff: {
        'infinite-scroll': '맨 위에서 당겨 새것을 받는다',
        spinner: '당긴 만큼 화살표가 돈다',
      },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'pull',
          '당겨서 새로고침',
          '목록을 아래로 당겼다 놓아 보세요',
          `<div class="ui-pull-to-refresh"><div class="ui-pull-to-refresh__head" aria-hidden="true">${icon('arrow-down')}<i class="ui-pull-to-refresh__spin"></i><span data-word>당기기</span></div><ul class="demo-gs-rows">${['평면도 고침', '단면도 올림', '모형 사진'].map((t) => `<li><span>${icon('file')}${t}</span></li>`).join('')}</ul></div>`,
        ),
    },
    {
      id: 'edge-swipe',
      ko: '엣지 스와이프',
      en: 'Edge swipe',
      also: ['가장자리 밀기', '뒤로 밀기', '스와이프 백'],
      keywords: [
        '화면 가장자리에서 밀기',
        '왼쪽 끝에서 밀어 뒤로',
        '끝에서 끌어 메뉴 열기',
        '앞 화면이 밀려 나감',
      ],
      use: '뒤로 가기나 옆 메뉴를 손가락 하나로 열 때. 화면 안의 뒤로 단추를 함께 둔다.',
      diff: { swipe: '맨 가장자리에서 시작한다', 'back-navigation': '단추 대신 손으로' },
      tokens: [],
      wide: true,
      stage: () =>
        phone(
          'edge',
          '엣지 스와이프',
          '왼쪽 끝에서 오른쪽으로 밀어 보세요',
          `<div class="ui-edge-swipe"><div class="ui-edge-swipe__under"><header><b>도면 목록</b></header><ul class="demo-gs-rows">${sheets
            .slice(0, 3)
            .map((t) => `<li><button type="button">${icon('file')}${t}</button></li>`)
            .join(
              '',
            )}</ul></div><div class="ui-edge-swipe__top"><header><button type="button" aria-label="뒤로">${icon('chevron-left')}</button><b data-title>1층 평면도</b></header>${pic('plan')}</div><i class="ui-edge-swipe__edge" aria-hidden="true"></i></div>`,
        ),
    },
  ],
};

/* ---------- behaviour ---------- */

/* tap: short and still opens; long or moved does not, and the line says why */
UI.part('gs-tap', (el) => {
  const ph = $('.demo-gs__phone', el),
    page = $('.demo-gs-page', el);
  let s: { x: number; y: number; t: number } | null = null,
    veto = false;
  $$('.demo-gs-rows button', el).forEach((b) => {
    on(b, 'pointerdown', (e) => {
      s = { x: e.clientX, y: e.clientY, t: performance.now() };
      veto = false;
      ring(ph, e, true);
    });
    on(b, 'pointerup', (e) => {
      ring(ph, e, false);
      if (!s) return;
      const dt = performance.now() - s.t,
        d = Math.hypot(e.clientX - s.x, e.clientY - s.y);
      s = null;
      if (d > 10) {
        veto = true;
        say(el, `${px(d)} 움직임: 탭이 아니라 끌기`);
      } else if (dt > 500) {
        veto = true;
        say(el, `${sec(dt)}: 너무 길어 길게 누르기에 가깝습니다`);
      } else say(el, `${sec(dt)}, 제자리: 탭으로 엽니다`);
    });
    on(b, 'pointerleave', (e) => ring(ph, e, false));
    on(b, 'click', (e) => {
      if (veto) {
        veto = false;
        return;
      }
      if (e.detail === 0) say(el, 'Enter 키: 탭과 같은 일');
      $('[data-title]', page).textContent = b.textContent.trim();
      page.hidden = false;
      $('header button', page).focus({ preventScroll: true });
    });
  });
  on($('header button', page), 'click', () => {
    page.hidden = true;
    say(el, '뒤로 단추를 탭했습니다');
  });
});

/* long-press: hold 0.5s still and the menu comes; right button and the menu key open the same */
UI.part('gs-long', (el) => {
  const ph = $('.demo-gs__phone', el),
    card = $('.demo-gs-card', el),
    menu = $('.demo-gs-menu', el);
  let timer = 0,
    fired = false;
  const open = (word: string) => {
    menu.hidden = false;
    say(el, word);
    $('button', menu).focus({ preventScroll: true });
  };
  const close = () => {
    menu.hidden = true;
  };
  track(card, ph, {
    down: (s) => {
      fired = false;
      close();
      s.hold = true;
      $('.demo-gs__touch', ph).setAttribute('data-hold', '');
      timer = window.setTimeout(() => {
        fired = true;
        open(`${sec(500)} 넘게 누름: 메뉴를 엽니다`);
      }, 500);
    },
    move: (dx, dy, s) => {
      if (Math.hypot(dx, dy) > 10 && !fired) {
        clearTimeout(timer);
        s.hold = false;
        say(el, '움직여서 길게 누르기가 취소됨');
      }
    },
    up: (dx, dy, dt) => {
      clearTimeout(timer);
      if (!fired && Math.hypot(dx, dy) <= 10) say(el, `${sec(dt)}: 짧아서 탭이 됩니다`);
    },
  });
  on(card, 'click', (e) => {
    if (fired) {
      e.preventDefault();
      fired = false;
    } else if (e.detail === 0) say(el, 'Enter 키는 탭. 메뉴 키나 Shift+F10으로 메뉴');
  });
  on(card, 'contextmenu', (e) => {
    e.preventDefault();
    if (menu.hidden)
      open(e.button === 2 ? '오른쪽 단추: 길게 누르기와 같은 메뉴' : '메뉴 키: 같은 메뉴');
  });
  on(menu, 'keydown', (e) => {
    UI.rove(menu, 'button', e);
    if (e.key === 'Escape') {
      close();
      card.focus();
    }
  });
  on(menu, 'click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    close();
    say(el, `${b.textContent.trim()}을 골랐습니다`);
    card.focus({ preventScroll: true });
  });
  on(ph, 'pointerdown', (e) => {
    if (!menu.hidden && !e.target.closest('.demo-gs-menu, .demo-gs-card')) close();
  });
});

/* swipe: far enough or fast enough turns the page; otherwise it springs back */
UI.part('gs-swipe', (el) => {
  const ph = $('.demo-gs__phone', el),
    area = $('.ui-swipe', el),
    track_ = $('.ui-swipe__track', el),
    dots = $$('.ui-swipe__dots i', el);
  let at = 0;
  const n = dots.length;
  const go = (i: number, word?: string) => {
    at = Math.max(0, Math.min(n - 1, i));
    track_.style.transition = '';
    track_.style.transform = `translateX(${-at * 100}%)`;
    dots.forEach((d, k) => d.toggleAttribute('data-on', k === at));
    if (word) say(el, `${word} · <span class="ui-mono">${at + 1}/${n}</span>`);
  };
  track(area, ph, {
    down: () => {
      track_.style.transition = 'none';
    },
    move: (dx) => {
      const edge = (at === 0 && dx > 0) || (at === n - 1 && dx < 0);
      track_.style.transform = `translateX(calc(${-at * 100}% + ${edge ? dx / 3 : dx}px))`;
    },
    up: (dx, dy, dt) => {
      const w = area.clientWidth,
        v = Math.abs(dx) / Math.max(dt, 1);
      if (Math.abs(dx) < 6) {
        go(at);
        return;
      }
      if (Math.abs(dx) > w * 0.3 || v > 0.5) {
        const next = at + (dx < 0 ? 1 : -1);
        if (next < 0 || next >= n) go(at, '끝이라 제자리');
        else
          go(next, `${v > 0.5 && Math.abs(dx) <= w * 0.3 ? '빠르게 튕김' : `${px(dx)} 밂`}: 넘김`);
      } else go(at, `${px(dx)}: 덜 밀어 제자리`);
    },
  });
  on(area, 'keydown', (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(at + 1, '오른쪽 화살표 키');
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(at - 1, '왼쪽 화살표 키');
    }
  });
});

/* swipe-to-delete: a little opens the button; far deletes at once; undo brings it back */
UI.part('gs-swd', (el) => {
  const ph = $('.demo-gs__phone', el);
  const W = () => $('.ui-swipe-to-delete', el).clientWidth;
  const shut = (face: El | null, keep: El) => {
    $$('.ui-swipe-to-delete__face', el).forEach((f) => {
      if (f !== keep) {
        f.style.transform = '';
        f.closest('li')!.removeAttribute('data-shown');
      }
    });
    if (face && !keep) face.style.transform = '';
  };
  const remove = (li: El, word: string) => {
    const name = $('.ui-swipe-to-delete__face span', li).textContent;
    li.setAttribute('data-gone', '');
    setTimeout(() => {
      li.hidden = true;
      li.removeAttribute('data-gone');
      $('.ui-swipe-to-delete__face', li).style.transform = '';
      li.removeAttribute('data-shown');
    }, 240);
    say(el, word);
    UI.snackbar(`${name}을 지웠습니다`, {
      action: '되돌리기',
      onAction: () => {
        li.hidden = false;
        say(el, '되돌렸습니다');
      },
      done: '되돌렸습니다',
    });
  };
  $$('.ui-swipe-to-delete li', el).forEach((li) => {
    const face = $('.ui-swipe-to-delete__face', li),
      open0 = () => (li.hasAttribute('data-shown') ? -72 : 0);
    let base = 0;
    track(face, ph, {
      down: () => {
        base = open0();
        shut(null, face);
        face.style.transition = 'none';
      },
      move: (dx) => {
        face.style.transform = `translateX(${Math.min(0, base + dx)}px)`;
      },
      up: (dx) => {
        face.style.transition = '';
        const x = Math.min(0, base + dx);
        if (Math.abs(dx) < 6 && base) {
          face.style.transform = '';
          li.removeAttribute('data-shown');
          say(el, '눌러서 닫음');
        } else if (x < -W() * 0.6) {
          face.style.transform = 'translateX(-100%)';
          remove(li, `${px(x)}: 끝까지 밀어 바로 지움`);
        } else if (x < -36) {
          face.style.transform = 'translateX(-4.5rem)';
          li.setAttribute('data-shown', '');
          $('.ui-swipe-to-delete__act', li).tabIndex = 0;
          say(el, `${px(x)}: 지우기 단추가 열림`);
        } else {
          face.style.transform = '';
          li.removeAttribute('data-shown');
          if (Math.abs(dx) >= 6) say(el, `${px(x)}: 덜 밀어 닫힘`);
        }
      },
    });
    on($('.ui-swipe-to-delete__act', li), 'click', () => remove(li, '지우기 단추를 탭함'));
    on(face, 'keydown', (e) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        remove(li, 'Delete 키: 같은 일');
      }
    });
  });
});

/* drag: the row lifts after a small move, others make room, it stays where dropped */
UI.part('gs-drag', (el) => {
  const ph = $('.demo-gs__phone', el),
    list = $('.ui-drag', el);
  const rows = () => $$('li', list);
  const name = (li: El) => $('span', li).textContent;
  $$('li', list).forEach((li) => {
    let from = 0,
      to = 0,
      h = 0,
      lifted = false;
    track(li, ph, {
      down: () => {
        from = to = rows().indexOf(li);
        h = li.offsetHeight;
        lifted = false;
      },
      move: (dx, dy) => {
        if (!lifted && Math.abs(dy) < 4) return;
        if (!lifted) {
          lifted = true;
          li.setAttribute('data-lifted', '');
        }
        const rs = rows(),
          max = rs.length - 1;
        const y = Math.max(-from * h, Math.min((max - from) * h, dy));
        to = Math.max(0, Math.min(max, Math.round(from + y / h)));
        li.style.transform = `translateY(${y}px)`;
        rs.forEach((r, i) => {
          if (r === li) return;
          r.style.transform =
            i > from && i <= to
              ? `translateY(${-h}px)`
              : i < from && i >= to
                ? `translateY(${h}px)`
                : '';
        });
      },
      up: () => {
        if (!lifted) {
          say(el, '움직이지 않아 끌기가 아님');
          return;
        }
        rows().forEach((r) => {
          r.style.transition = 'none';
          r.style.transform = '';
        });
        li.removeAttribute('data-lifted');
        const rs = rows().filter((r) => r !== li);
        list.insertBefore(li, rs[to] || null);
        requestAnimationFrame(() =>
          rows().forEach((r) => {
            r.style.transition = '';
          }),
        );
        say(
          el,
          from === to
            ? '제자리에 놓음'
            : `${name(li)}: <span class="ui-mono">${from + 1}</span>번째에서 <span class="ui-mono">${to + 1}</span>번째로`,
        );
      },
    });
    on(li, 'keydown', (e) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const rs = rows(),
        i = rs.indexOf(li),
        j = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (j < 0 || j >= rs.length) return;
      if (j < i) list.insertBefore(li, rs[j]!);
      else list.insertBefore(li, rs[j]!.nextSibling);
      li.focus();
      say(el, `Alt+화살표: ${name(li)}을 <span class="ui-mono">${j + 1}</span>번째로`);
    });
  });
});

/* pinch: two fingers set the zoom by their distance; a mouse uses Ctrl+wheel (what a touchpad pinch sends) */
UI.part('gs-pinch', (el) => {
  const ph = $('.demo-gs__phone', el),
    area = $('.ui-pinch', el),
    picEl = $('.ui-pinch__pic', el),
    zt = $('[data-z]', el);
  const pts = new Map();
  let z = 1,
    z0 = 1,
    d0 = 0;
  const set = (v: number, word: string) => {
    z = Math.max(1, Math.min(4, v));
    picEl.style.transform = `scale(${z})`;
    zt.textContent = `${z.toFixed(1)}×`;
    if (word) say(el, `${word} · <span class="ui-mono">${z.toFixed(1)}×</span>`);
  };
  const dist = () => {
    const [a, b] = [...pts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  on(area, 'pointerdown', (e) => {
    area.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    ring(ph, e, true);
    if (pts.size === 2) {
      d0 = dist();
      z0 = z;
    } else
      say(el, e.pointerType === 'touch' ? '손가락 하나: 한 손가락 더' : '마우스는 Ctrl+휠로 벌림');
  });
  on(area, 'pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    ring(ph, e, true);
    if (pts.size === 2 && d0)
      set((z0 * dist()) / d0, dist() > d0 ? '두 손가락 벌림' : '두 손가락 오므림');
  });
  const end = (e: any) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) d0 = 0;
    if (!pts.size) ring(ph, e, false);
  };
  on(area, 'pointerup', end);
  on(area, 'pointercancel', end);
  area.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      set(z * Math.exp(-e.deltaY * 0.01), e.deltaY < 0 ? 'Ctrl+휠 벌림' : 'Ctrl+휠 오므림');
    },
    { passive: false },
  );
  on(area, 'keydown', (e) => {
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      set(z + 0.5, '+ 키');
    }
    if (e.key === '-') {
      e.preventDefault();
      set(z - 0.5, '- 키');
    }
    if (e.key === '0') set(1, '0 키: 처음 크기');
  });
});

/* double-tap: two taps within 0.3s and close together like the photo; one tap does nothing */
UI.part('gs-double', (el) => {
  const ph = $('.demo-gs__phone', el),
    area = $('.ui-double-tap', el),
    like = $('.ui-double-tap__like', el),
    n = $('[data-n]', el);
  let last: { t: number; x: number; y: number } | null = null,
    single = 0;
  const setLike = (v: boolean, word: string) => {
    like.setAttribute('aria-pressed', String(v));
    n.innerHTML = UI.countWords(v ? 1 : 0);
    say(el, word);
  };
  const heart = (e: any) => {
    const b = area.getBoundingClientRect();
    area.insertAdjacentHTML(
      'beforeend',
      `<i class="ui-double-tap__heart" style="left:${e.clientX - b.left}px;top:${e.clientY - b.top}px">${icon('heart')}</i>`,
    );
    const h = area.lastElementChild;
    setTimeout(() => h!.remove(), 700);
  };
  track(area, ph, {
    up: (dx, dy, dt, s, cancel) => {
      if (cancel || Math.hypot(dx, dy) > 10) return;
      const now = performance.now();
      if (last && now - last.t < 300 && Math.hypot(s.x - last.x, s.y - last.y) < 24) {
        clearTimeout(single);
        heart({ clientX: s.x, clientY: s.y });
        setLike(true, `두 번, 사이 ${sec(now - last.t)}: 좋아요`);
        last = null;
      } else {
        last = { t: now, x: s.x, y: s.y };
        single = window.setTimeout(() => {
          say(el, '한 번만 누름: 아무 일 없음');
          last = null;
        }, 320);
      }
    },
  });
  on(like, 'click', () =>
    setLike(like.getAttribute('aria-pressed') !== 'true', '단추로도 같은 일'),
  );
});

/* pull-to-refresh: from the top, pull past the line and let go; it loads once, then the new row is on top */
UI.part('gs-pull', (el) => {
  const ph = $('.demo-gs__phone', el),
    box = $('.ui-pull-to-refresh', el),
    list = $('.demo-gs-rows', el),
    word = $('[data-word]', el);
  const LINE = 36;
  let busy = false,
    n = 0;
  const setPull = (y: number) => {
    box.style.setProperty('--_pull', `${y}px`);
    box.style.setProperty('--_turn', `${Math.min(1, y / LINE) * 180}deg`);
  };
  track(box, ph, {
    accept: () => !busy,
    down: () => {
      box.dataset.state = 'pulling';
    },
    move: (dx, dy) => {
      const y = Math.max(0, dy) * 0.5;
      setPull(Math.min(y, 48));
      word.textContent = y >= LINE ? '놓으면 새로고침' : '당기기';
      box.toggleAttribute('data-ready', y >= LINE);
    },
    up: (dx, dy) => {
      const y = Math.max(0, dy) * 0.5;
      box.removeAttribute('data-ready');
      if (y < LINE) {
        box.dataset.state = 'idle';
        setPull(0);
        say(el, y > 4 ? `${px(y)} 당김: 덜 당겨 그대로` : '아래로 당겨야 합니다');
        return;
      }
      busy = true;
      box.dataset.state = 'loading';
      setPull(LINE);
      word.textContent = '새로고침 중';
      say(el, `${px(y)} 당겨 놓음: 새로고침`);
      setTimeout(() => {
        n++;
        list.insertAdjacentHTML(
          'afterbegin',
          `<li data-new><span>${icon('file')}새 도면 ${n}</span><i class="ui-mono">방금</i></li>`,
        );
        box.dataset.state = 'idle';
        setPull(0);
        busy = false;
        word.textContent = '당기기';
        say(el, `새 항목 <span class="ui-mono">${n}</span>개를 받음`);
      }, 900);
    },
  });
});

/* edge-swipe: only a start at the left edge drags the page back; elsewhere nothing happens */
UI.part('gs-edge', (el) => {
  const ph = $('.demo-gs__phone', el),
    box = $('.ui-edge-swipe', el),
    top = $('.ui-edge-swipe__top', el);
  const EDGE = 14;
  const show = (open: boolean, word: string) => {
    top.style.transition = '';
    top.style.transform = open ? '' : 'translateX(100%)';
    box.toggleAttribute('data-back', !open);
    box.style.setProperty('--_back', open ? '0' : '1');
    if (word) say(el, word);
  };
  track(box, ph, {
    accept: (e) =>
      !box.hasAttribute('data-back') && e.clientX - box.getBoundingClientRect().left <= EDGE,
    reject: (e) => {
      if (!box.hasAttribute('data-back') && !e.target.closest('button'))
        say(
          el,
          `가장자리에서 ${px(e.clientX - box.getBoundingClientRect().left)}: 가운데라 아무 일 없음`,
        );
    },
    down: () => {
      top.style.transition = 'none';
    },
    move: (dx) => {
      const x = Math.max(0, dx);
      top.style.transform = `translateX(${x}px)`;
      box.style.setProperty('--_back', String(Math.min(1, x / box.clientWidth)));
    },
    up: (dx) => {
      if (dx > box.clientWidth * 0.35) show(false, `가장자리에서 ${px(dx)} 밂: 뒤로`);
      else show(true, `${px(dx)}: 덜 밀어 제자리`);
    },
  });
  on($('.ui-edge-swipe__top header button', el), 'click', () => show(false, '뒤로 단추: 같은 일'));
  on($('.ui-edge-swipe__under', el), 'click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $('[data-title]', top).textContent = b.textContent.trim();
    show(true, '줄을 탭해 다시 들어감');
  });
  on(el, 'keydown', (e) => {
    if (e.altKey && e.key === 'ArrowLeft' && !box.hasAttribute('data-back')) {
      e.preventDefault();
      show(false, 'Alt+왼쪽: 뒤로');
    }
  });
});
