/* ui.ts: the registry and the markup helpers every component shares. The icons are in icons.ts, the behaviour (parts,
   floating surfaces, dialogs, messages) in behaviours.ts; topics/index.ts loads both and registers every topic.

   Registry
     UI.topic({ id, ko, en, group, note, items: [...] })   one definition per topics/<topic>.ts, registered by topics/index.ts
     UI.tokens([...])                                      the roles (src/tokens/tokens.ts)
     UI.catalog()                                          the registry as plain data (catalog.json)
   Markup helpers, for an item's render(p) and stage(p)
     UI.attrs(id, p)     -> class="ui-<id>" data-<prop>="<value>" ...   (the HTML side of a Figma variant)
     UI.icon(name)       -> a line icon on a 24 unit grid (lucide; scripts/import-icons.ts)   UI.icons({ name: "<path .../>" }) adds more
     UI.pic()            -> a plain grey box that stands for a picture (any name argument is ignored)
     UI.esc(text)        UI.uid(prefix)
     UI.countWords(n, words?) -> a count shown as digits and read with its words (" 3개", words as text): hidden first,
                            the digits hidden from screen readers (style the digits' user-select where it is shown)
   Behaviour (behaviours.ts)
     UI.part(name, fn)   fn(element) runs once for every [data-ui~="name"]; UI.init(root) wires a subtree
     UI.float(trigger, panel, opt)   open a .ui-float under its trigger; closes on outside press and Escape
     UI.rove(panel, selector, event) arrow keys move focus among the matches
     UI.open(dialog) UI.close(dialog)   also data-open="#id" and data-close in markup
     UI.toast(text, opt) UI.snackbar(text, opt)   also data-toast="..." and data-snackbar="..." in markup
   Shared parts: menu, tabs, radios, pick, and the attribute data-toggle (flips aria-pressed).

   A page without a build step gets UI on window from the browser build (src/lib/browser.ts). */
import type { DividerOptions } from './divider';
import { icon, icons } from './icons';
import type { DrawApi } from '../drawing/draw';

/** An element as the topics use it: any HTML element, which may also carry a sample's own state (el._t, el.uiReady). */
export type El = HTMLElement & { [key: string]: any };
/** An item's property values: one value per property, the first of each list by default. */
export type Props = Record<string, any>;

/** One part of a system: a component, a term, a drawing mark or a page template. */
export interface Item {
  id: string;
  ko: string;
  en: string;
  also?: string[];
  kind?: string;
  avoid?: boolean;
  keywords?: string[];
  use?: string;
  diff?: Record<string, string>;
  props?: Record<string, string[]>;
  labels?: Record<string, any>;
  parts?: Record<string, string>;
  /** Which parts the caller of the item's React component fills (ADR-005): `children`, the one part that is its main
      content, and `props`, the others, each a prop named after the part in camelCase. Every other part is drawn by
      the component. */
  slots?: { children?: string; props?: string[] };
  /** Other topics whose stylesheet the item's markup needs besides its own (a list that holds the form's checkbox:
      `['form']`), in the order src/pages/catalog.css loads them. scripts/export-catalog.ts lists them in the item's
      CSS files, before its own. */
  needs?: string[];
  tokens?: string[];
  prefix?: string;
  figma?: string;
  render?: (p: Props) => string;
  stage?: (p: Props) => string;
  /** Set by UI.topic. */
  topic?: string;
  system?: string;
  [more: string]: any;
}

/** One topic: a group of items with one stylesheet, written as topics/<topic>.ts. */
export interface Topic {
  id: string;
  ko: string;
  en: string;
  group?: string;
  note?: string;
  kind?: string;
  system?: string;
  prefix?: string;
  items: Item[];
  [more: string]: any;
}

export interface System {
  id: string;
  ko: string;
  en: string;
  prefix: string;
  issue?: number;
}

/** A group of roles; the registries are src/tokens/tokens.ts, whose own types this repeats and the registration checks
    against them: that file is this preset's, and another project that takes this folder has its own values in its place. */
export interface TokenGroup {
  group: string;
  en: string;
  system?: 'drawing' | 'layout';
  items: {
    path: string;
    type: 'color' | 'size' | 'time' | 'text' | 'number';
    ko: string;
    edit?: false;
  }[];
}

export interface FloatApi {
  readonly isOpen: boolean;
  open(): void;
  close(refocus?: boolean): void;
  toggle(): void;
}

export interface UiApi {
  topics: Topic[];
  items: Map<string, Item>;
  parts: Record<string, (el: El) => void>;
  tokenGroups: TokenGroup[];
  systems: System[];
  $: <E extends Element = El>(s: string, r?: ParentNode) => E;
  $$: <E extends Element = El>(s: string, r?: ParentNode) => E[];
  on: (
    el: EventTarget,
    ev: string,
    fn: (e: any) => void,
    o?: boolean | AddEventListenerOptions,
  ) => void;
  system(def: Omit<System, 'prefix'> & { prefix?: string }): void;
  prefix(id: string): string;
  topic(def: Topic): void;
  tokens(groups: TokenGroup[]): void;
  cssVar(path: string): string;
  defaults(it: Item): Props;
  figmaWord(s: unknown): string;
  figmaProp(k: string, v: unknown): string;
  catalog(): unknown;
  esc(s: unknown): string;
  uid(p?: string): string;
  countWords(n: number, words?: string): string;
  attrs(id: string, p?: Props, more?: string): string;
  icons(defs: Record<string, string>): Record<string, string>;
  icon(name: string, size?: string | number): string;
  pic(...ignored: unknown[]): string;
  /** A divider between two panes ([role=separator], `.ui-split-view__divider`): dragged, or moved with the arrow
      keys, Home and End (divider.ts). */
  divider(el: HTMLElement, opt: DividerOptions): void;
  /* behaviours.ts */
  part(name: string, fn: (el: El) => void): void;
  init(root?: ParentNode): void;
  float(
    trigger: HTMLElement,
    panel: HTMLElement,
    opt?: { onOpen?: () => void; onClose?: () => void },
  ): FloatApi;
  rove(panel: ParentNode, selector: string, e: KeyboardEvent): void;
  open(d: HTMLDialogElement | null | undefined): void;
  close(d: HTMLDialogElement | null | undefined): void;
  toast(text: string, opt?: { type?: string; duration?: number }): HTMLElement;
  snackbar(
    text: string,
    opt?: { action?: string; done?: string; duration?: number; onAction?: () => void },
  ): HTMLElement;
  /** The drawing system, set by src/lib/drawing/draw.ts. */
  draw: DrawApi;
  /** Whatever a topic shares with the others (UI.button, UI.tag ...). */
  [more: string]: any;
}

const topics: Topic[] = [];
const items = new Map<string, Item>();
const parts: Record<string, (el: El) => void> = {};
const tokenGroups: TokenGroup[] = [];
export const UI = { topics, items, parts, tokenGroups } as UiApi;

export const $ = <E extends Element = El>(s: string, r: ParentNode = document): E =>
  r.querySelector(s) as E;
export const $$ = <E extends Element = El>(s: string, r: ParentNode = document): E[] =>
  Array.from(r.querySelectorAll(s)) as E[];
export const on = (
  el: EventTarget,
  ev: string,
  fn: (e: any) => void,
  o?: boolean | AddEventListenerOptions,
): void => el.addEventListener(ev, fn, o);
UI.$ = $;
UI.$$ = $$;
UI.on = on;

/* ---------- registry ---------- */

/* the design system has several systems sharing one set of values and one theme mechanism.
   Each has its own class prefix, so a drawing mark is never mistaken for a UI component.
   A system with no topics yet is still listed (the catalogue shows it as not started). */
const systems: System[] = [];
UI.systems = systems;
UI.system = (def) => {
  if (!systems.some((s) => s.id === def.id)) systems.push({ prefix: def.id + '-', ...def });
};
UI.system({ id: 'ui', ko: 'UI 시스템', en: 'UI', prefix: 'ui-' });
UI.system({ id: 'drawing', ko: '도면 시스템', en: 'Drawing', prefix: 'draw-', issue: 8 });
UI.system({ id: 'layout', ko: '레이아웃 시스템', en: 'Layout', prefix: 'layout-', issue: 9 });
const systemOf = (id: string): System => systems.find((s) => s.id === id) || systems[0]!;
UI.prefix = (id) => {
  const p = (items.get(id) || ({} as Partial<Item>)).prefix;
  return p != null ? p : 'ui-';
};

UI.topic = (def) => {
  def.kind = def.kind || 'component';
  def.system = systemOf(def.system || 'ui').id;
  def.items.forEach((it) => {
    it.topic = def.id;
    it.system = def.system;
    /* the class is prefix + id. An item whose id is its whole class (a page template, template-<id>; a part
       whose plain id is taken elsewhere, layout-card) sets prefix: '' on itself or on its topic */
    it.prefix =
      it.prefix != null
        ? it.prefix
        : def.prefix != null
          ? def.prefix
          : systemOf(def.system!).prefix;
    it.kind = it.kind || def.kind;
    it.figma = it.figma || `${def.en} / ${it.en}`;
    it.props = it.props || {};
    if (items.has(it.id))
      console.error(
        `UI: the id "${it.id}" is registered twice (${items.get(it.id)!.topic}, ${def.id})`,
      );
    items.set(it.id, it);
  });
  topics.push(def);
};
UI.tokens = (groups) => {
  tokenGroups.push(...groups);
};
UI.cssVar = (path) => '--' + path.replace(/\//g, '-');

/* first value of every property is its default */
UI.defaults = (it) => Object.fromEntries(Object.entries(it.props || {}).map(([k, v]) => [k, v[0]]));

/* "has-icon" -> "Has icon": how a property or a value is written in Figma */
UI.figmaWord = (s) => {
  const t = String(s).replace(/-/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};
UI.figmaProp = (k, v) => `${UI.figmaWord(k)}=${UI.figmaWord(v)}`;

UI.catalog = () => ({
  note: 'Generated from the topics of src/lib/ui, src/lib/drawing and src/lib/catalog/layout and the role registries of src/tokens/tokens.ts. Do not edit; run scripts/export-catalog.ts.',
  rule: 'Figma component "<Topic> / <Name>" = HTML class "<prefix><id>" (the prefix is the system\'s: ui-, draw-, layout-). Figma property "Prop=Value" = HTML attribute data-prop="value" (kebab-case). Token path "color/ink" = CSS custom property --color-ink.',
  systems: systems.map((s) => ({
    id: s.id,
    ko: s.ko,
    en: s.en,
    prefix: s.prefix,
    topics: topics.filter((t) => t.system === s.id).map((t) => t.id),
  })),
  topics: topics.map((t) => ({
    id: t.id,
    ko: t.ko,
    en: t.en,
    system: t.system,
    group: t.group,
    kind: t.kind,
    note: t.note,
    items: t.items.map((it) => ({
      id: it.id,
      ko: it.ko,
      en: it.en,
      also: it.also || [],
      kind: it.kind,
      avoid: !!it.avoid,
      keywords: it.keywords || [],
      use: it.use || '',
      diff: it.diff || {},
      figma: {
        component: it.figma,
        properties: Object.fromEntries(
          Object.entries(it.props!).map(([k, v]) => [UI.figmaWord(k), v.map(UI.figmaWord)]),
        ),
      },
      html: {
        class: it.prefix + it.id,
        attributes: Object.fromEntries(Object.entries(it.props!).map(([k, v]) => ['data-' + k, v])),
      },
      defaults: UI.defaults(it),
      parts: it.parts || {},
      ...(it.slots ? { slots: it.slots } : {}),
      ...(it.cad ? { cad: it.cad } : {}),
      tokens: it.tokens || [],
    })),
  })),
  tokens: tokenGroups.flatMap((g) =>
    g.items.map((t) => ({
      path: t.path,
      css: UI.cssVar(t.path),
      type: t.type,
      group: g.en,
      system: g.system || 'shared',
      ko: t.ko,
      derived: t.edit === false,
    })),
  ),
});

/* ---------- markup helpers ---------- */

UI.esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );
let uid = 0;
UI.uid = (p = 'u') => `${p}-${++uid}`;
UI.countWords = (n, words = `${n}개`) =>
  `<span class="ui-vh"> ${UI.esc(words)}</span><span aria-hidden="true">${n}</span>`;

UI.attrs = (id, p = {}, more = '') =>
  `class="${UI.prefix(id)}${id}${more ? ' ' + more : ''}"` +
  Object.entries(p)
    .map(([k, v]) => (v === undefined || v === null ? '' : ` data-${k}="${UI.esc(v)}"`))
    .join('');

UI.icons = icons;
UI.icon = icon;

/* a picture is shown as a plain grey box: the sample is about the part around it, not the picture */
UI.pic = () =>
  '<svg class="ui-pic" viewBox="0 0 160 100" preserveAspectRatio="none" aria-hidden="true"></svg>';
