/* react.ts: what the React components of src/components/ share (ADR-005): the data-* attributes of a root, written as
   UI.attrs writes them, the line icons as React elements, drawn as UI.icon draws them, and counts as UI.countWords
   writes them (uiCountWords). No DOM at import, so the components render on a server and in the node tests. */
import { createElement, Fragment, type ReactElement, type ReactNode, type Ref } from 'react';
import { iconDefs } from './icons';

/** `{ 'data-<key>': value }` for every key with a value, as UI.attrs writes `data-<key>="<value>"`. Keys are the
    catalogue's (`has-action`), not the props' camelCase. */
export function dataProps(p: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null) out[`data-${k}`] = v;
  return out;
}

/** The class names given, without the empty ones. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

/** A line icon on the 24 unit grid, the same svg as UI.icon(name, size). */
export function uiIcon(name: string, size?: string | number): ReactElement {
  return createElement('svg', {
    className: 'ui-icon',
    ...(size ? { 'data-size': String(size) } : {}),
    viewBox: '0 0 24 24',
    'aria-hidden': true,
    dangerouslySetInnerHTML: { __html: iconDefs[name] || '' },
  });
}

/** A count shown as digits and read with its words, the same markup as UI.countWords(n, words): a number, or a string
    of digits, gets `label(n)` (by default `${n}개`) visually hidden first, with its space, and the digits hidden from
    screen readers; a number that is not finite is nothing; anything else (a word, an element) is returned as given. */
export function uiCountWords(
  count: ReactNode,
  label: (n: number) => string = (n) => `${n}개`,
): ReactNode {
  if (typeof count === 'number' && !Number.isFinite(count)) return null;
  const n =
    typeof count === 'number'
      ? count
      : typeof count === 'string' && /^(0|[1-9]\d*)$/.test(count)
        ? Number(count)
        : null;
  if (n === null) return count;
  return createElement(
    Fragment,
    null,
    createElement('span', { className: 'ui-vh' }, ` ${label(n)}`),
    createElement('span', { 'aria-hidden': true }, n),
  );
}

/** Hands an element to the caller's ref from a component's own callback ref, and returns what React 19 calls on
    detach: the caller's own cleanup when its callback ref returned one, otherwise the ref given `null`. */
export function passRef<T>(ref: Ref<T> | undefined, el: T): () => void {
  if (typeof ref === 'function') {
    const done = ref(el);
    return typeof done === 'function' ? done : () => ref(null);
  }
  if (ref) (ref as { current: T | null }).current = el;
  return () => {
    if (ref) (ref as { current: T | null }).current = null;
  };
}
