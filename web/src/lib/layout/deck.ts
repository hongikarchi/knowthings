/* deck.ts: a run of pages shown one at a time, filling the window. Names no project. Needs layout.ts and deck.css.

   Layout.deck(host, pages, o) -> { show(index | id), at() }
     host    the element the deck fills
     pages   [{ id, name, group, template, slots, mode }]
               id        the page's address (#id) and the target of data-go
               name      short: in the step bar, and on the button that leads to the page
               group     the name of the step bar's group the page belongs to; pages of one group follow each other
               template  a template's id; slots as that template takes them
     o       { frame: "wide" | "a3", brand: { ink, white, label, inset }, back: "이전", viewer: false }

   What it does: builds every page with Layout.page (step bar, page number, previous and next from the list), fits
   the pages to the window, shows one, and turns them: the buttons and the step bar (data-go), the arrow keys,
   PageUp and PageDown, Home and End, the wheel (one page a gesture), and the address (#id).
   Any element with data-go="<id>" inside a page leads to that page.
   A pressed picture opens whole with its alt text as caption (its larger file, if the picture has one: full);
   o.viewer false: off. When the picture has others (Layout.h.picture: more, or pictures of the page sharing its set),
   they page by the arrow keys and by a press on the picture or on the arrows at its sides, with a count (2 / 3).
   Escape, or a press beside the picture, closes it and returns to the page. */
import {
  Layout as L,
  type Frame,
  type Furniture,
  type Mode,
  type Slots,
  type StepGroup,
} from './layout';

export interface DeckPage {
  id: string;
  name: string;
  group: string;
  template: string;
  slots?: Slots;
  mode?: Mode;
}

export interface DeckOptions {
  frame?: Frame;
  brand?: Furniture['brand'];
  back?: string;
  forward?: string;
  names?: string;
  viewer?: false;
}

interface Shown {
  src: string;
  alt?: string;
  full?: string;
}

export function deck(host: HTMLElement, pages: DeckPage[], o: DeckOptions = {}) {
  const groups: (StepGroup & { pages: { id: string; name: string }[] })[] = [];
  const placeAt: [number, number][] = [];
  let at = 0;
  pages.forEach((p) => {
    let g = groups[groups.length - 1];
    if (!g || g.name !== p.group) {
      g = { name: p.group, pages: [] };
      groups.push(g);
    }
    placeAt.push([groups.length - 1, g.pages.length]);
    g.pages.push({ id: p.id, name: p.name });
  });

  host.classList.add('layout-deck');
  host.innerHTML =
    pages
      .map((p, i) => {
        const prev = pages[i - 1],
          next = pages[i + 1];
        return (
          '<div class="layout-deck__cell" id="' +
          L.h.esc(p.id) +
          '"><div class="layout-stage">' +
          L.page(p.template, {
            frame: o.frame,
            slots: p.slots,
            mode: p.mode,
            furniture: {
              brand: o.brand ? { go: pages[0]?.id, ...o.brand } : null,
              steps: groups,
              at: placeAt[i],
              names: o.names,
              number: i + 1 + '/' + pages.length,
              back: prev ? '← ' + (o.back || '이전') : null,
              backId: prev && prev.id,
              next: next ? next.name + ' →' : null,
              nextId: next && next.id,
            },
          }) +
          '</div></div>'
        );
      })
      .join('') +
    (o.viewer === false
      ? ''
      : '<div class="layout-viewer" hidden><button type="button" class="layout-viewer__turn" data-dir="back" aria-label="' +
        L.h.esc(o.back || '이전') +
        '">‹</button><figure class="layout-viewer__figure"><img class="layout-viewer__picture" alt=""><figcaption class="layout-viewer__caption"><span class="layout-viewer__count"></span><span class="layout-viewer__text"></span></figcaption></figure><button type="button" class="layout-viewer__turn" data-dir="next" aria-label="' +
        L.h.esc(o.forward || '다음') +
        '">›</button></div>');

  const cells = Array.from(host.querySelectorAll<HTMLElement>('.layout-deck__cell')),
    viewer = host.querySelector<HTMLElement>('.layout-viewer');
  const indexOf = (id: string) => cells.map((c) => c.id).indexOf(id);
  function fit() {
    cells.forEach((c) => {
      L.fit(c.firstElementChild as Element);
      const page = c.querySelector<HTMLElement>('.layout-page');
      if (page) L.track(page);
    });
  }
  function closeViewer() {
    if (viewer) viewer.hidden = true;
  }
  function show(i: number | string) {
    if (typeof i === 'string') i = indexOf(i);
    at = Math.max(0, Math.min(cells.length - 1, i));
    closeViewer();
    cells.forEach((c, k) => {
      if (k === at) c.dataset.state = 'current';
      else delete c.dataset.state;
      c.inert = k !== at;
    });
    const cur = cells[at];
    if (cur && window.history && history.replaceState) history.replaceState(null, '', '#' + cur.id);
  }

  if (viewer)
    host.querySelectorAll('.layout-deck__cell .layout-picture img').forEach((img) => {
      const box = img.parentNode as HTMLElement;
      box.setAttribute('role', 'button');
      box.tabIndex = 0;
    });
  /* the pictures an opened picture pages through: its set on the page, or itself and its more */
  let list: Shown[] = [],
    pos = 0;
  function one(box: Element): Shown {
    const img = box.querySelector('img') as HTMLImageElement;
    return { src: img.getAttribute('src') || '', alt: img.alt, full: img.dataset.full };
  }
  function setOf(box: HTMLElement): { list: Shown[]; at: number } {
    if (box.dataset.set) {
      const same = Array.from(
        box.closest('.layout-page')?.querySelectorAll<HTMLElement>('.layout-picture[data-set]') ??
          [],
      ).filter((b) => b.dataset.set === box.dataset.set && b.querySelector('img'));
      return { list: same.map(one), at: same.indexOf(box) };
    }
    let more: Shown[] = [];
    try {
      more = JSON.parse(box.dataset.more || '[]');
    } catch {
      more = [];
    }
    return { list: [one(box)].concat(more), at: 0 };
  }
  function turn(i: number) {
    if (!viewer) return;
    pos = (i + list.length) % list.length;
    const p = list[pos],
      img = viewer.querySelector('img') as HTMLImageElement;
    if (!p) return;
    img.src = p.full || p.src;
    img.alt = p.alt || '';
    (viewer.querySelector('.layout-viewer__text') as HTMLElement).textContent = p.alt || '';
    (viewer.querySelector('.layout-viewer__count') as HTMLElement).textContent =
      list.length > 1 ? pos + 1 + ' / ' + list.length : '';
  }
  function open(box: HTMLElement) {
    if (!viewer) return;
    const s = setOf(box);
    list = s.list;
    viewer.dataset.count = String(list.length);
    turn(Math.max(0, s.at));
    viewer.hidden = false;
  }

  host.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;
    if (viewer && !viewer.hidden) {
      const dir = target.closest<HTMLElement>('.layout-viewer__turn');
      if (dir) {
        turn(pos + (dir.dataset.dir === 'back' ? -1 : 1));
        return;
      }
      if (target.closest('.layout-viewer__picture') && list.length > 1) {
        turn(pos + 1);
        return;
      }
      closeViewer();
      return;
    }
    const go = target.closest<HTMLElement>('[data-go]'),
      pic = viewer && target.closest<HTMLElement>('.layout-picture');
    if (go) {
      const i = indexOf(go.dataset.go || '');
      if (i >= 0) show(i);
      return;
    }
    if (pic && pic.querySelector('img')) open(pic);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key,
      open_ = viewer && !viewer.hidden,
      target = ev.target as HTMLElement;
    if (k === 'Escape') {
      closeViewer();
      return;
    }
    if (
      (k === 'Enter' || k === ' ') &&
      viewer &&
      target.classList &&
      target.classList.contains('layout-picture')
    ) {
      ev.preventDefault();
      if (open_) closeViewer();
      else open(target);
      return;
    }
    if (open_) {
      if (
        list.length > 1 &&
        (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ')
      ) {
        ev.preventDefault();
        turn(pos + 1);
      } else if (list.length > 1 && (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp')) {
        ev.preventDefault();
        turn(pos - 1);
      }
      return;
    }
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown') {
      ev.preventDefault();
      show(at + 1);
    } else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') {
      ev.preventDefault();
      show(at - 1);
    } else if (k === 'Home') {
      ev.preventDefault();
      show(0);
    } else if (k === 'End') {
      ev.preventDefault();
      show(cells.length - 1);
    }
  });
  /* the wheel turns one page per gesture */
  let sum = 0,
    last = 0,
    lock = 0;
  host.addEventListener(
    'wheel',
    (ev) => {
      if (ev.ctrlKey || (viewer && !viewer.hidden)) return;
      ev.preventDefault();
      const now = Date.now(),
        d = Math.abs(ev.deltaY) >= Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
      if (now < lock) {
        lock = Math.max(lock, now + 140);
        return;
      }
      if (now - last > 200) sum = 0;
      last = now;
      sum += ev.deltaMode === 1 ? d * 40 : d;
      if (Math.abs(sum) < 40) return;
      show(at + (sum > 0 ? 1 : -1));
      sum = 0;
      lock = now + 620;
    },
    { passive: false },
  );
  window.addEventListener('resize', fit);
  window.addEventListener('hashchange', () => {
    const i = indexOf(location.hash.slice(1));
    if (i >= 0 && i !== at) show(i);
  });

  fit();
  L.ready(host);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  show(Math.max(0, indexOf(location.hash.slice(1))));
  return { show, at: () => at };
}

L.deck = deck;
