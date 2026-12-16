/* Topic: 메뉴 아이콘 (Menu icons). Registry and behaviour; the look is in menu-icons.css.
   Each icon is a square ghost button; the sample shows it in the small piece of screen where it
   lives and opens what it opens. Menus and panels here use the popover attribute (top layer), so
   the frame around the cells never cuts them; the part "mi-pop" places them by their button.
   Icons drawn here for this topic (24 grid, stroke only, not from lucide): waffle, bento, doner,
   veggie-burger, stairs. Hamburger, kebab, meatballs and sliders are the shared table's
   menu, more-vertical, more-horizontal and sliders. */
import { UI, type Topic, type El } from '../ui';

const { icon, attrs, esc, $, $$, on } = UI;

UI.icons({
  waffle:
    '<circle cx="5" cy="5" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="19" cy="5" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="19" r="1"/><circle cx="12" cy="19" r="1"/><circle cx="19" cy="19" r="1"/>',
  bento:
    '<rect x="3" y="3" width="5" height="5" rx="1"/><rect x="10" y="3" width="5" height="5" rx="1"/><rect x="17" y="3" width="5" height="5" rx="1"/><rect x="3" y="10" width="5" height="5" rx="1"/><rect x="10" y="10" width="5" height="5" rx="1"/><rect x="17" y="10" width="5" height="5" rx="1"/><rect x="3" y="17" width="5" height="5" rx="1"/><rect x="10" y="17" width="5" height="5" rx="1"/><rect x="17" y="17" width="5" height="5" rx="1"/>',
  doner: '<path d="M3 6h18"/><path d="M6.5 12h11"/><path d="M10 18h4"/>',
  'veggie-burger': '<path d="M4 9h16"/><path d="M4 15h16"/>',
  stairs: '<path d="M3 6h18"/><path d="M3 12h12"/><path d="M3 18h6"/>',
});

const glyphs: Record<string, string> = {
  hamburger: 'menu',
  kebab: 'more-vertical',
  meatballs: 'more-horizontal',
  waffle: 'waffle',
  bento: 'bento',
  doner: 'doner',
  'veggie-burger': 'veggie-burger',
  stairs: 'stairs',
  'sliders-icon': 'sliders',
};

/* the icon button; with a panel id it opens that popover */
const iconBtn = (id: string, p = {}, label = '메뉴', pop = '', haspopup = 'menu') =>
  `<button type="button" ${attrs(id, { size: 'm', ...p })} aria-label="${label}"${pop ? ` popovertarget="${pop}" aria-haspopup="${haspopup}" aria-expanded="false"` : ''}>${icon(glyphs[id]!)}</button>`;
const opt = (g: string, t: string, more = '') =>
  `<button type="button" class="ui-opt" role="menuitem"${more}>${g ? icon(g) : ''}${t}</button>`;
const menuPanel = (id: string, label: string, html: string, extra = '') =>
  `<div class="ui-float demo-mi-pop" id="${id}" popover role="menu" aria-label="${label}"${extra}>${html}</div>`;
const variants = { size: ['m', 's'], state: ['default', 'hover', 'pressed', 'focus'] };

const files: [string, string, number][] = [
  ['배치도.dwg', '12.03', 3],
  ['평면도.dwg', '12.09', 8],
  ['단면도.dwg', '12.07', 5],
];

export const menuIcons: Topic = {
  id: 'menu-icons',
  ko: '메뉴 아이콘',
  en: 'Menu icons',
  group: 'parts',
  note: '누르면 메뉴가 열리는 작은 아이콘들',
  items: [
    {
      id: 'hamburger',
      ko: '햄버거 메뉴',
      en: 'Hamburger',
      also: ['햄버거 버튼', '줄 세 개', '메뉴 버튼'],
      keywords: ['가로줄 세 개', '왼쪽 위 줄 세 개', '누르면 옆에서 메뉴가 나옴'],
      use: '좁은 화면에서 큰 메뉴를 접어 둘 때.',
      diff: {
        kebab: '화면 전체의 길 메뉴',
        'veggie-burger': '줄이 셋',
        'mobile-menu': '그 메뉴를 여는 단추',
      },
      props: variants,
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'size/control',
        'size/control-s',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => iconBtn('hamburger', p, '메뉴 열기'),
      stage: () =>
        `<div class="demo-phone demo-mi-phone" data-edge="top" data-ui="mi-drawer"><header class="demo-mi-bar">${iconBtn('hamburger', { size: 's' }, '메뉴 열기').replace('<button', '<button aria-expanded="false"')}<b data-title>평면도</b></header><div class="demo-lines"></div><div class="demo-mi-scrim" hidden></div><nav class="demo-mi-drawer" aria-label="메뉴" hidden>${['평면도', '단면도', '모형', '일정'].map((t, i) => `<button type="button" class="ui-opt"${i === 0 ? ' aria-current="page"' : ''}>${t}</button>`).join('')}</nav></div>`,
    },
    {
      id: 'kebab',
      ko: '케밥 메뉴',
      en: 'Kebab',
      also: ['세로 점 세 개', '더 보기', '점 세 개 메뉴'],
      keywords: ['세로로 선 점 세 개', '줄 끝의 점 세 개', '이 줄에 할 일 더 보기'],
      use: '한 줄이나 한 항목에 딸린 일을 모아 둘 때.',
      diff: { meatballs: '점이 세로로 선다', hamburger: '그 항목 하나의 메뉴' },
      props: variants,
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'size/control',
        'size/control-s',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => iconBtn('kebab', p, '더 보기'),
      stage: () =>
        `<ul class="demo-mi-rows" data-ui="mi-pop mi-kebab">${files
          .slice(0, 2)
          .map(([f, d]) => {
            const id = UI.uid('mi');
            return `<li>${icon('file')}<span>${f}</span><i class="ui-mono">${d}</i>${iconBtn('kebab', { size: 's' }, `${f} 더 보기`, id)}${menuPanel(id, '더 보기', opt('edit', '이름 바꾸기') + opt('copy', '복사본 만들기') + '<hr class="ui-sep">' + opt('trash', '지우기', ' data-tone="danger"'), ' data-align="end"')}</li>`;
          })
          .join('')}</ul>`,
    },
    {
      id: 'meatballs',
      ko: '미트볼 메뉴',
      en: 'Meatballs',
      also: ['가로 점 세 개', '더 보기', '말줄임 메뉴'],
      keywords: ['가로로 놓인 점 세 개', '카드 구석의 점 세 개', '더 할 수 있는 일'],
      use: '카드나 머리줄에 딸린 일을 모아 둘 때.',
      diff: { kebab: '점이 가로로 눕는다', bento: '한 항목에 딸린 일' },
      props: variants,
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'size/control',
        'size/control-s',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => iconBtn('meatballs', p, '더 보기'),
      stage: () => {
        const id = UI.uid('mi');
        return `<div class="demo-mi-card" data-ui="mi-pop mi-say"><span class="demo-mi-card__pic">${UI.pic('section')}</span><span class="demo-mi-card__body"><b>A-201 단면도</b><span class="ui-mono">1:100</span></span>${iconBtn('meatballs', { size: 's' }, '단면도 더 보기', id)}${menuPanel(id, '단면도', opt('share', '공유') + opt('download', '내려받기') + opt('bookmark', '담아 두기'), ' data-align="end"')}</div>`;
      },
    },
    {
      id: 'waffle',
      ko: '와플 메뉴',
      en: 'Waffle',
      also: ['앱 런처', '점 아홉 개', '그리드 메뉴'],
      keywords: ['점 아홉 개 네모', '다른 앱으로 가는 단추', '오른쪽 위 점 격자'],
      use: '같은 회사의 다른 프로그램으로 옮겨 갈 때.',
      diff: { bento: '점으로 그린다. 다른 앱으로 간다', hamburger: '이 앱 밖으로 간다' },
      props: variants,
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'type/small',
        'space/1',
        'space/2',
        'size/control',
        'size/control-s',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => iconBtn('waffle', p, '다른 앱'),
      stage: () => {
        const id = UI.uid('mi');
        return `<div class="demo-screen demo-mi-desk" data-ui="mi-pop mi-app"><header class="demo-mi-bar"><b data-title>도면함</b><span class="demo-mi-gap"></span>${iconBtn('waffle', { size: 's' }, '다른 앱', id)}</header><div class="demo-lines"></div><div class="ui-float demo-mi-pop demo-mi-apps" id="${id}" popover role="menu" aria-label="다른 앱" data-align="end">${[
          ['folder', '도면함'],
          ['box', '모형'],
          ['calendar', '일정'],
          ['mail', '메일'],
          ['image', '사진'],
          ['users', '사람'],
        ]
          .map(
            ([g, t]) =>
              `<button type="button" role="menuitem" data-app="${t}">${icon(g!)}<span>${t}</span></button>`,
          )
          .join('')}</div></div>`;
      },
    },
    {
      id: 'bento',
      ko: '벤토 메뉴',
      en: 'Bento',
      also: ['네모 아홉 개', '전체 메뉴', '바로 가기 판'],
      keywords: ['작은 네모 아홉 개', '도시락 칸 모양 단추', '모든 기능 한눈에'],
      use: '이 프로그램의 모든 기능을 한 판에 펼칠 때.',
      diff: { waffle: '네모로 그린다. 이 앱 안에서', 'bento-grid': '화면 배치가 아니라 단추' },
      props: variants,
      tokens: [
        'color/hover',
        'color/ink-3',
        'color/line',
        'type/small',
        'space/1',
        'space/2',
        'radius/s',
        'line/hair',
      ],
      render: (p) => iconBtn('bento', p, '전체 메뉴'),
      stage: () => {
        const id = UI.uid('mi');
        return `<div class="demo-screen demo-mi-desk" data-ui="mi-pop mi-app"><header class="demo-mi-bar">${iconBtn('bento', { size: 's' }, '전체 메뉴', id)}<b data-title>도면</b></header><div class="demo-lines"></div><div class="ui-float demo-mi-pop demo-mi-all" id="${id}" popover role="menu" aria-label="전체 메뉴">${[
          ['도면', '12'],
          ['모형', '3'],
          ['일정', '5'],
          ['자료', '48'],
        ]
          .map(
            ([t, n]) =>
              `<button type="button" role="menuitem" data-app="${t}"><b>${t}</b><span class="ui-mono">${n}</span></button>`,
          )
          .join('')}</div></div>`;
      },
    },
    {
      id: 'doner',
      ko: '도너 메뉴',
      en: 'Döner',
      also: ['거르기 아이콘', '역삼각 줄', '필터 줄'],
      keywords: ['아래로 갈수록 짧은 줄 세 개', '가운데 맞춘 줄', '목록 거르기'],
      use: '목록을 조건으로 거르는 판을 열 때.',
      diff: { stairs: '가운데로 줄어든다. 거른다', 'sliders-icon': '켜고 끄는 조건만' },
      props: variants,
      tokens: ['space/1', 'space/3'],
      render: (p) => iconBtn('doner', p, '거르기'),
      stage: () => {
        const id = UI.uid('mi');
        return `<div class="demo-mi-list" data-ui="mi-pop mi-filter"><header class="demo-mi-bar"><b>도면 <span class="ui-mono" data-n>3</span></b><span class="demo-mi-gap"></span>${iconBtn('doner', { size: 's' }, '거르기', id, 'dialog')}</header><ul>${files.map(([f]) => `<li data-kind="${f.slice(0, 2)}">${icon('file')}${f}</li>`).join('')}</ul><div class="ui-float demo-mi-pop demo-mi-panel" id="${id}" popover role="dialog" aria-label="거르기" data-align="end"><p class="ui-label">종류</p>${['배치', '평면', '단면'].map((t) => `<label class="ui-checkbox"><input type="checkbox" checked value="${t}"><span class="ui-checkbox__box"></span><span>${t}도</span></label>`).join('')}</div></div>`;
      },
    },
    {
      id: 'veggie-burger',
      ko: '베지 버거',
      en: 'Veggie burger',
      also: ['두 줄 메뉴', '줄 두 개'],
      keywords: ['가로줄 두 개', '줄 하나 빠진 햄버거', '좁은 도구 줄의 메뉴'],
      use: '아주 좁은 도구 줄에서 작은 메뉴를 열 때.',
      diff: { hamburger: '줄이 둘. 작은 메뉴' },
      props: variants,
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'size/control',
        'size/control-s',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => iconBtn('veggie-burger', p, '보기 메뉴'),
      stage: () => {
        const id = UI.uid('mi');
        return `<div class="demo-screen demo-mi-view" data-ui="mi-pop mi-say"><span class="demo-mi-view__pic">${UI.pic('plan')}</span><div class="demo-mi-tools">${iconBtn('veggie-burger', { size: 's' }, '보기 메뉴', id)}</div>${menuPanel(id, '보기', opt('zoom-in', '크게') + opt('zoom-out', '작게') + opt('maximize', '화면에 맞춤'), ' data-align="end"')}</div>`;
      },
    },
    {
      id: 'stairs',
      ko: '계단 아이콘',
      en: 'Stairs',
      also: ['정렬 아이콘', '계단 줄', '소트 버튼'],
      keywords: ['왼쪽 맞춘 짧아지는 줄', '계단 모양 줄 세 개', '순서 바꾸기'],
      use: '목록을 무엇으로 줄 세울지 고를 때.',
      diff: { doner: '왼쪽에 붙어 줄어든다. 줄 세운다', 'sort-indicator': '고르는 메뉴를 연다' },
      props: variants,
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'size/control',
        'size/control-s',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => iconBtn('stairs', p, '정렬'),
      stage: () => {
        const id = UI.uid('mi');
        return `<div class="demo-mi-list" data-ui="mi-pop mi-sort"><header class="demo-mi-bar"><b data-title>이름순</b><span class="demo-mi-gap"></span>${iconBtn('stairs', { size: 's' }, '정렬', id)}</header><ul>${files
          .slice()
          .sort((a, b) => a[0].localeCompare(b[0], 'ko'))
          .map(
            ([f, d, n]) =>
              `<li data-name="${f}" data-date="${d}" data-n="${n}">${icon('file')}<span>${f}</span><i class="ui-mono">${d}</i></li>`,
          )
          .join('')}</ul>${menuPanel(
          id,
          '정렬',
          [
            ['name', '이름순'],
            ['date', '날짜순'],
            ['n', '판이 많은 순'],
          ]
            .map(
              ([k, t], i) =>
                `<button type="button" class="ui-opt" role="menuitemradio" aria-checked="${i === 0}" data-key="${k}">${t}</button>`,
            )
            .join(''),
          ' data-align="end"',
        )}</div>`;
      },
    },
    {
      id: 'sliders-icon',
      ko: '슬라이더 아이콘',
      en: 'Sliders icon',
      also: ['설정 아이콘', '조절 아이콘', '필터 설정'],
      keywords: ['손잡이 달린 가로줄', '조절 막대 모양 단추', '보기 설정 열기'],
      use: '보기를 값으로 조절하는 판을 열 때.',
      diff: { doner: '값을 조절한다', slider: '그 판을 여는 단추' },
      props: variants,
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'size/control',
        'size/control-s',
        'radius/s',
        'motion/fast',
      ],
      render: (p) => iconBtn('sliders-icon', p, '보기 설정'),
      stage: () => {
        const id = UI.uid('mi');
        return `<div class="demo-screen demo-mi-view" data-ui="mi-pop mi-tune"><span class="demo-mi-view__pic" data-pic>${UI.pic('site')}</span><div class="demo-mi-tools">${iconBtn('sliders-icon', { size: 's' }, '보기 설정', id, 'dialog')}</div><div class="ui-float demo-mi-pop demo-mi-panel" id="${id}" popover role="dialog" aria-label="보기 설정" data-align="end"><span class="ui-label">흐리기</span><div class="ui-slider" data-ui="slider"><input type="range" min="0" max="80" value="0" aria-label="흐리기"><output>0%</output></div><label class="ui-switch"><input type="checkbox" role="switch"><span class="ui-switch__track"></span><span>격자 보기</span></label></div></div>`;
      },
    },
  ],
};

/* ---------- behaviour ---------- */

/* mi-pop: every [popovertarget] inside opens its panel under it; a pick closes it and says so */
UI.part('mi-pop', (el) => {
  $$('[popovertarget]', el).forEach((b) => {
    const panel = document.getElementById(b.getAttribute('popovertarget')!);
    if (!panel) return;
    const place = () => {
      const r = b.getBoundingClientRect(),
        p = panel.getBoundingClientRect(),
        gap = 4;
      let top = r.bottom + gap;
      if (top + p.height > innerHeight - 8) top = Math.max(8, r.top - gap - p.height);
      const left = panel.dataset.align === 'end' ? r.right - p.width : r.left;
      panel.style.left = Math.max(8, Math.min(left, innerWidth - p.width - 8)) + 'px';
      panel.style.top = top + 'px';
    };
    /* while open, a scroll of a frame that holds its button (a table's frame, a column, the page) or a resize closes
       it: a panel in the top layer that stayed would part from its button. A scroll elsewhere leaves it open. */
    const stop = () => {
      removeEventListener('scroll', moved, true);
      removeEventListener('resize', moved);
    };
    function moved(e: Event) {
      if (!panel!.isConnected)
        return stop(); /* the sample was drawn again while its menu was open */
      const t = e.target;
      if (e.type === 'resize' || t === document || (t instanceof Node && t.contains(b)))
        panel!.hidePopover();
    }
    on(panel, 'toggle', (e) => {
      const open = e.newState === 'open';
      b.setAttribute('aria-expanded', String(open));
      if (open) {
        place();
        const f = $('[role^=menuitem], input, button', panel);
        if (f) f.focus();
        addEventListener('scroll', moved, true);
        addEventListener('resize', moved);
      } else stop();
    });
    on(panel, 'keydown', (e) => UI.rove(panel, '[role^=menuitem]', e));
    on(panel, 'click', (e) => {
      const it = e.target.closest('[role^=menuitem]');
      if (!it) return;
      if (it.getAttribute('role') === 'menuitemradio')
        $$('[role=menuitemradio]', panel).forEach((x) =>
          x.setAttribute('aria-checked', String(x === it)),
        );
      panel.hidePopover();
      b.focus();
      el.dispatchEvent(new CustomEvent('mi-pick', { detail: { item: it, button: b } }));
    });
  });
});

const words = (it: El) => (it.dataset.app || it.textContent).trim();

/* mi-say (samples): a pick is answered with a toast */
UI.part('mi-say', (el) => on(el, 'mi-pick', (e) => UI.toast(`${words(e.detail.item)}: 했습니다`)));

/* mi-app (samples): a pick goes to that app or that part */
UI.part('mi-app', (el) =>
  on(el, 'mi-pick', (e) => {
    $('[data-title]', el).textContent = words(e.detail.item);
  }),
);

/* mi-kebab (sample): the row menu; 지우기 removes the row and offers it back */
UI.part('mi-kebab', (el) =>
  on(el, 'mi-pick', (e) => {
    const row = e.detail.button.closest('li'),
      name = $('span', row).textContent,
      w = words(e.detail.item);
    if (w === '지우기') {
      row.hidden = true;
      UI.snackbar(`${name}을 지웠습니다`, {
        action: '되돌리기',
        onAction: () => {
          row.hidden = false;
        },
        done: '되돌렸습니다',
      });
    } else UI.toast(`${name}: ${w}`);
  }),
);

/* mi-filter (sample): the boxes in the panel hide and show the rows */
UI.part('mi-filter', (el) => {
  const panel = document.getElementById($('[popovertarget]', el).getAttribute('popovertarget')!)!;
  on(panel, 'change', () => {
    const on_ = $$('input', panel)
      .filter((x) => x.checked)
      .map((x) => x.value.slice(0, 2));
    let n = 0;
    $$('li', el).forEach((li) => {
      li.hidden = !on_.includes(li.dataset.kind);
      if (!li.hidden) n++;
    });
    $('[data-n]', el).textContent = n as any;
  });
});

/* mi-sort (sample): the radio items sort the rows */
UI.part('mi-sort', (el) =>
  on(el, 'mi-pick', (e) => {
    const k = e.detail.item.dataset.key,
      ul = $('ul', el);
    const rows = $$('li', ul).sort((a: any, b: any) =>
      k === 'n'
        ? b.dataset.n - a.dataset.n
        : k === 'date'
          ? b.dataset.date.localeCompare(a.dataset.date)
          : a.dataset.name.localeCompare(b.dataset.name, 'ko'),
    );
    ul.append(...rows);
    $('[data-title]', el).textContent = e.detail.item.textContent.trim();
  }),
);

/* mi-tune (sample): the panel's values change the picture at once */
UI.part('mi-tune', (el) => {
  const panel = document.getElementById($('[popovertarget]', el).getAttribute('popovertarget')!)!,
    pic = $('[data-pic]', el);
  on(panel, 'input', (e) => {
    if (e.target.type === 'range') pic.style.opacity = String(1 - e.target.value / 100);
  });
  on(panel, 'change', (e) => {
    if (e.target.type === 'checkbox') pic.toggleAttribute('data-grid', e.target.checked);
  });
});

/* mi-drawer (sample): the hamburger opens a drawer inside the phone */
UI.part('mi-drawer', (el) => {
  const b = $('.ui-hamburger', el),
    nav = $('.demo-mi-drawer', el),
    scrim = $('.demo-mi-scrim', el);
  const set = (open: boolean) => {
    nav.hidden = scrim.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
    if (open) ($('[aria-current]', nav) || $('button', nav)).focus();
    else b.focus();
  };
  on(b, 'click', () => set(nav.hidden as boolean));
  on(scrim, 'click', () => set(false));
  on(nav, 'keydown', (e) => {
    UI.rove(nav, 'button', e);
    if (e.key === 'Escape') set(false);
  });
  on(nav, 'click', (e) => {
    const it = e.target.closest('button');
    if (!it) return;
    $$('button', nav).forEach((x) =>
      x === it ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'),
    );
    $('[data-title]', el).textContent = it.textContent;
    set(false);
  });
});
void esc;
