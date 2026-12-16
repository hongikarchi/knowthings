/* behaviours.ts: the behaviour every component shares. Parts are wired by name from data-ui; floating surfaces,
   dialogs, toasts and snackbars; the shared parts menu, tabs, radios and pick, and the attribute data-toggle.
   It adds to UI (ui.ts) and listens on the document once, when it loads. */
import { UI, $, $$, on, type El, type FloatApi } from './ui';

const parts = UI.parts;

/* ---------- wiring ---------- */

UI.part = (name, fn) => {
  parts[name] = fn;
};
UI.init = (root = document) => {
  $$('[data-ui]', root).forEach((el) => {
    if (el.uiReady) return;
    el.uiReady = true;
    el.dataset.ui!.split(/\s+/).forEach((n) => {
      if (!parts[n]) return console.warn(`UI: no part named "${n}"`);
      try {
        parts[n]!(el);
      } catch (err) {
        console.error(`UI: part "${n}" failed`, err);
      }
    });
  });
};

/* ---------- floating surface ---------- */

UI.float = (trigger, panel, opt = {}) => {
  const outside = (e: any) => {
    if (!panel.contains(e.target) && !trigger.contains(e.target)) api.close(false);
  };
  const api: FloatApi = {
    get isOpen() {
      return !panel.hidden;
    },
    open() {
      if (!panel.hidden) return;
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', outside, true);
      if (opt.onOpen) opt.onOpen();
    },
    close(refocus?: boolean) {
      if (panel.hidden) return;
      panel.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', outside, true);
      if (opt.onClose) opt.onClose();
      if (refocus) trigger.focus();
    },
    toggle() {
      panel.hidden ? api.open() : api.close(false);
    },
  };
  const esc = (e: any) => {
    if (e.key === 'Escape' && !panel.hidden) {
      e.stopPropagation();
      api.close(true);
    }
  };
  on(panel, 'keydown', esc);
  on(trigger, 'keydown', esc);
  return api;
};

UI.rove = (panel, selector, e) => {
  const list = $$(selector, panel).filter(
    (i) => !i.hidden && i.getAttribute('aria-disabled') !== 'true' && !i.disabled,
  );
  if (!list.length) return;
  const i = list.indexOf(document.activeElement as El);
  const next = (
    {
      ArrowDown: list[(i + 1) % list.length],
      ArrowUp: list[(i - 1 + list.length) % list.length],
      Home: list[0],
      End: list[list.length - 1],
    } as Record<string, El | undefined>
  )[e.key];
  if (next) {
    e.preventDefault();
    next.focus();
  }
};

/* ---------- layers (dialog) ---------- */

UI.open = (d) => {
  if (!d || d.open) return;
  d.classList.remove('is-closing');
  d.showModal();
};
UI.close = (d) => {
  if (!d || !d.open || d.classList.contains('is-closing')) return;
  d.classList.add('is-closing');
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    /* messages that were shown inside this dialog outlive it */
    $$('.ui-toast-region, .ui-snackbar-region', d).forEach((r) =>
      (
        $$('dialog[open]')
          .filter((x) => x !== d && !x.classList.contains('is-closing'))
          .pop() || document.body
      ).append(r),
    );
    d.classList.remove('is-closing');
    d.close();
  };
  on(d, 'animationend', end, { once: true });
  setTimeout(end, 260);
};
on(document, 'click', (e) => {
  const opener = e.target.closest('[data-open]');
  if (opener) UI.open($(opener.dataset.open));
  const closer = e.target.closest('[data-close]');
  if (closer) UI.close(closer.closest('dialog'));
  /* a press on the backdrop lands on the dialog itself */
  if (e.target.matches && e.target.matches('dialog.ui-layer') && e.target.dataset.strict !== 'true')
    UI.close(e.target);
  const t = e.target.closest('[data-toast]');
  if (t) UI.toast(t.dataset.toast, { type: t.dataset.toastType });
  const s = e.target.closest('[data-snackbar]');
  if (s)
    UI.snackbar(s.dataset.snackbar, {
      action: s.dataset.snackbarAction,
      done: s.dataset.snackbarDone,
    });
  const g = e.target.closest('[data-toggle]');
  if (g) g.setAttribute('aria-pressed', String(g.getAttribute('aria-pressed') !== 'true'));
  /* sample links go nowhere */
  const a = e.target.closest('a[href="#"]');
  if (a) e.preventDefault();
});
on(
  document,
  'cancel',
  (e) => {
    if (e.target.matches && e.target.matches('dialog.ui-layer')) {
      e.preventDefault();
      UI.close(e.target);
    }
  },
  true,
);

/* ---------- toast and snackbar ---------- */

const region = (kind: string): El => {
  let r: El | null = $(`.ui-${kind}-region`);
  if (!r) {
    r = document.createElement('div');
    r.className = `ui-${kind}-region`;
    r.setAttribute('role', 'status');
    r.setAttribute('aria-live', 'polite');
    document.body.append(r);
  }
  /* a modal dialog sits in the top layer; a message shown while one is open goes inside it,
     unless that dialog is already on its way out */
  const top = $$('dialog[open]')
    .filter((d) => !d.classList.contains('is-closing'))
    .pop();
  (top || document.body).append(r);
  return r;
};
const leave = (el: HTMLElement) => {
  el.classList.add('is-leaving');
  setTimeout(() => el.remove(), 200);
};
UI.toast = (text, opt = {}) => {
  const el = document.createElement('div');
  el.className = 'ui-toast';
  el.dataset.type = opt.type || 'neutral';
  const icon = { success: 'check', danger: 'alert' }[el.dataset.type];
  el.innerHTML = (icon ? UI.icon(icon) : '') + `<span>${UI.esc(text)}</span>`;
  region('toast').append(el);
  setTimeout(() => leave(el), opt.duration || 2400);
  return el;
};
UI.snackbar = (text, opt = {}) => {
  const el = document.createElement('div');
  el.className = 'ui-snackbar';
  el.innerHTML = `<span>${UI.esc(text)}</span>`;
  const timer = setTimeout(() => leave(el), opt.duration || 5000);
  if (opt.action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ui-snackbar__action';
    b.textContent = opt.action;
    on(b, 'click', () => {
      clearTimeout(timer);
      leave(el);
      if (opt.onAction) opt.onAction();
      if (opt.done) UI.toast(opt.done);
    });
    el.append(b);
  }
  const r = region('snackbar');
  r.replaceChildren(el); /* one snackbar at a time */
  return el;
};

/* ---------- shared parts ---------- */

/* menu: a button with aria-haspopup and a [role=menu] .ui-float beside it */
UI.part('menu', (el) => {
  const btn = $('[aria-haspopup]', el),
    panel = $('[role=menu]', el);
  const f = UI.float(btn, panel, {
    onOpen: () => {
      const first = $('[role^=menuitem]', panel);
      if (first) first.focus();
    },
  });
  on(btn, 'click', f.toggle);
  on(btn, 'keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      f.open();
    }
  });
  on(panel, 'keydown', (e) => {
    UI.rove(panel, '[role^=menuitem]', e);
    if (e.key === 'Tab') f.close(false);
  });
  on(panel, 'click', (e) => {
    const it = e.target.closest('[role^=menuitem]');
    if (!it || it.getAttribute('aria-disabled') === 'true') return;
    if (it.getAttribute('role') === 'menuitemradio')
      $$('[role=menuitemradio]', panel).forEach((x) =>
        x.setAttribute('aria-checked', String(x === it)),
      );
    f.close(true);
    el.dispatchEvent(new CustomEvent('ui-pick', { bubbles: true, detail: it }));
  });
});

/* tabs: [role=tablist] with [role=tab] buttons, then one [role=tabpanel] per tab, in order */
UI.part('tabs', (el) => {
  const tabs = $$('[role=tab]', el),
    panels = $$('[role=tabpanel]', el);
  const pick = (t: El, focus?: boolean) => {
    tabs.forEach((x, i) => {
      const sel = x === t;
      x.setAttribute('aria-selected', String(sel));
      x.tabIndex = sel ? 0 : -1;
      if (panels[i]) panels[i].hidden = !sel;
    });
    if (focus) t.focus();
    el.dispatchEvent(new CustomEvent('ui-pick', { bubbles: true, detail: t }));
  };
  tabs.forEach((t) => on(t, 'click', () => pick(t)));
  on(el, 'keydown', (e) => {
    const i = tabs.indexOf(document.activeElement as El),
      k = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (i < 0 || !k) return;
    e.preventDefault();
    pick(tabs[(i + k + tabs.length) % tabs.length]!, true);
  });
});

/* radios: a [role=radiogroup] of [role=radio] buttons (segmented control, rating ...) */
UI.part('radios', (el) => {
  const list = $$('[role=radio]', el);
  const pick = (t: El, focus?: boolean) => {
    list.forEach((x) => {
      const sel = x === t;
      x.setAttribute('aria-checked', String(sel));
      x.tabIndex = sel ? 0 : -1;
    });
    if (focus) t.focus();
    el.dataset.value = t.dataset.value || t.textContent!.trim();
    el.dispatchEvent(new CustomEvent('ui-pick', { bubbles: true, detail: t }));
  };
  list.forEach((t) => on(t, 'click', () => pick(t)));
  on(el, 'keydown', (e) => {
    const i = list.indexOf(document.activeElement as El),
      k = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[
        e.key
      ];
    if (i < 0 || !k) return;
    e.preventDefault();
    pick(list[(i + k + list.length) % list.length]!, true);
  });
});

/* pick: one of the [data-pick] children is current (a menu bar, a list, a tab bar) */
UI.part('pick', (el) => {
  on(el, 'click', (e) => {
    const it = e.target.closest('[data-pick]');
    if (!it || !el.contains(it) || it.getAttribute('aria-disabled') === 'true') return;
    $$('[data-pick]', el).forEach((x) =>
      x === it
        ? x.setAttribute('aria-current', el.dataset.current || 'page')
        : x.removeAttribute('aria-current'),
    );
  });
});
