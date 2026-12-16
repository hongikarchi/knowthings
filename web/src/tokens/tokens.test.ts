import { expect, test } from 'vitest';
import { drawing, layout, ui, type TokenGroup } from './tokens';
import entry from './tokens.css?raw';

// Every value file, as text, by its path from this folder ('./ui/tokens.raw.css').
const files = import.meta.glob<string>('./*/**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const imported = [...entry.matchAll(/@import\s+'([^']+)'/g)].map((m) => m[1] ?? '');
const local = imported.filter((path) => path.startsWith('.'));
const paths = (groups: TokenGroup[]): string[] => groups.flatMap((g) => g.items.map((t) => t.path));

test('tokens.css imports the fonts and every value file once', () => {
  expect(imported[0]).toBe('/fonts/fonts.css');
  expect(imported).toHaveLength(local.length + 1);
  expect([...local].sort()).toEqual(Object.keys(files).sort());
});

test('every role of tokens.ts is declared in a value file', () => {
  const declared = new Set<string>();
  for (const css of Object.values(files))
    for (const match of css.matchAll(/(--[\w-]+)\s*:/g)) declared.add(match[1] ?? '');
  for (const path of paths([...ui, ...drawing, ...layout]))
    expect(declared.has('--' + path.replaceAll('/', '-')), path).toBe(true);
});

test('each role is named once, in its own system', () => {
  const all = paths([...ui, ...drawing, ...layout]);
  expect(new Set(all).size).toBe(all.length);
  expect(paths(drawing).every((p) => p.startsWith('draw/'))).toBe(true);
  expect(paths(layout).every((p) => p.startsWith('layout/'))).toBe(true);
  expect([paths(ui).length, paths(drawing).length, paths(layout).length]).toEqual([100, 125, 72]);
});

// The chart roles are repeated on document pages (layout/themes/document.css), so a page keeps its light or dark
// steps under any UI theme; the copies must match the UI's light roles and its dark theme.
test('document pages repeat the chart roles of the light and dark themes', () => {
  const block = (css: string, selector: string): Record<string, string> => {
    const start = css.indexOf(selector + ' {');
    expect(start, selector).toBeGreaterThan(-1);
    const body = css.slice(start, css.indexOf('}', start));
    return Object.fromEntries(
      [...body.matchAll(/(--color-(?:sequential|diverging)-[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [
        m[1],
        m[2],
      ]),
    );
  };
  const doc = files['./layout/themes/document.css'] ?? '';
  const light = block(files['./ui/tokens.semantic.css'] ?? '', ':root');
  const dark = block(files['./ui/themes/dark.css'] ?? '', ":root[data-mode='dark']");
  expect(Object.keys(light)).toHaveLength(10);
  expect(block(doc, '.layout-page')).toEqual(light);
  expect(block(doc, ".layout-page[data-mode='dark']")).toEqual(dark);
  expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
});
