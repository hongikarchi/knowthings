/* markup.ts: the registry-comparison of ADR-005, "One markup". markup.json holds the registry's render(p) of every
   item with a React component, with its defaults and with each single-prop variant (scripts/export-catalog.ts).
   matchRegistry renders a React component with the same props and lists every difference of its root: the tag, the
   classes and the data-* attributes. A component's test asserts that the list is empty. */
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import exported from './markup.json';

interface Variant {
  changed: Record<string, string>;
  html: string;
}
const { components, icons } = exported as {
  components: { id: string; variants: Variant[] }[];
  icons: Record<string, string>;
};

/** The shared line icons the registry draws, by name: the inner SVG of each (catalog.json's `icons`). */
export function registryIcons(): Record<string, string> {
  return icons;
}

/** The registry's variants of an item: its defaults (`changed` empty), then one prop changed at a time. */
export function registryVariants(id: string): Variant[] {
  const found = components.find((c) => c.id === id);
  if (!found)
    throw new Error(
      `no component "${id}" in src/lib/catalog/markup.json: run node scripts/export-catalog.ts`,
    );
  return found.variants;
}

export interface Root {
  tag: string;
  classes: string[];
  data: Record<string, string>;
}

/** The first element of a markup string: its tag, its classes (sorted) and its data-* attributes. */
export function rootOf(html: string): Root {
  const m = /<([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/.exec(
    html,
  );
  if (!m) throw new Error(`no element in: ${html.slice(0, 80)}`);
  const attrs: Record<string, string> = {};
  for (const a of m[2]!.matchAll(/([^\s=>/]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))
    attrs[a[1]!.toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
  const unescape = (s: string) =>
    s
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  return {
    tag: m[1]!.toLowerCase(),
    classes: (attrs.class || '').split(/\s+/).filter(Boolean).sort(),
    data: Object.fromEntries(
      Object.entries(attrs)
        .filter(([k]) => k.startsWith('data-'))
        .map(([k, v]) => [k, unescape(v)]),
    ),
  };
}

/** A catalogue key as a prop name: `has-action` is `hasAction`. */
export const propName = (key: string): string =>
  key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

export interface MatchOptions {
  /** Keys whose prop is the element's own boolean (`checked`, `disabled`): 'true' and 'false' are passed as booleans. */
  booleans?: string[];
  /** Variants not compared, by `key=value`, each with the reason in the test. */
  skip?: string[];
  /** Data attributes the registry writes that the component leaves out on purpose, or the reverse. */
  ignoreData?: string[];
}

/** Every difference between the registry's root and the component's, over the defaults and each single-prop variant. */
export function matchRegistry(
  id: string,
  render: (props: Record<string, any>) => ReactElement,
  opts: MatchOptions = {},
): string[] {
  const problems: string[] = [];
  const ignore = new Set(
    (opts.ignoreData || []).map((k) => (k.startsWith('data-') ? k : `data-${k}`)),
  );
  for (const v of registryVariants(id)) {
    const label =
      Object.entries(v.changed)
        .map(([k, x]) => `${k}=${x}`)
        .join(',') || 'defaults';
    if (opts.skip?.includes(label)) continue;
    const props: Record<string, any> = {};
    for (const [k, x] of Object.entries(v.changed))
      props[propName(k)] = opts.booleans?.includes(k) ? x === 'true' : x;
    const want = rootOf(v.html);
    const got = rootOf(renderToStaticMarkup(render(props)));
    if (want.tag !== got.tag) problems.push(`${label}: tag ${got.tag}, registry ${want.tag}`);
    if (want.classes.join(' ') !== got.classes.join(' '))
      problems.push(
        `${label}: class "${got.classes.join(' ')}", registry "${want.classes.join(' ')}"`,
      );
    const keys = new Set([...Object.keys(want.data), ...Object.keys(got.data)]);
    for (const k of keys)
      if (!ignore.has(k) && want.data[k] !== got.data[k])
        problems.push(
          `${label}: ${k}="${got.data[k] ?? '(none)'}", registry "${want.data[k] ?? '(none)'}"`,
        );
  }
  return problems;
}

/** A markup string with every tag's attributes lowercased and sorted, and `/>` written as `>`, so a component's whole
    markup can be compared with the registry's: React writes attributes in its own order and case (`inputMode`,
    `readOnly=""`) and closes empty tags with `/>`. */
export function normalizeMarkup(html: string): string {
  return html.replace(
    /<([a-z][\w-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*\/?>/g,
    (_, tag: string, attrs: string) => {
      const list = [...attrs.matchAll(/([^\s=>/]+)(?:="([^"]*)")?/g)]
        .map(([, k, v]) => (v ? `${k!.toLowerCase()}="${v}"` : k!.toLowerCase()))
        .sort();
      return `<${tag}${list.map((a) => ' ' + a).join('')}>`;
    },
  );
}
