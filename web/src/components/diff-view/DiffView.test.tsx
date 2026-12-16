import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { DiffView, type DiffFile } from './DiffView';

/* the registry's sample change */
const files: DiffFile[] = [
  {
    path: 'tokens/color.json',
    uncommitted: true,
    lines: [
      { kind: 'same', old: 11, new: 11, text: '  "ink": "#1f1e1c",' },
      { kind: 'del', old: 12, text: '  "line": "#e4e2dd",' },
      { kind: 'add', new: 12, text: '  "line": "#dcd9d3",' },
      { kind: 'same', old: 13, new: 13, text: '  "ground": "#faf9f7"' },
    ],
  },
  {
    path: 'ui/button.css',
    lines: [
      { kind: 'gap', text: '39줄 같음' },
      { kind: 'same', old: 40, new: 40, text: '.ui-button {' },
      { kind: 'del', old: 41, text: '  border-radius: 6px;' },
      { kind: 'add', new: 41, text: '  border-radius: var(--radius-s);' },
      { kind: 'add', new: 42, text: '  gap: var(--space-1);' },
      { kind: 'same', old: 42, new: 43, text: '}' },
    ],
  },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('diff-view', (p) => <DiffView files={files} {...p} />)).toEqual([]);
});

test('the head cuts the folders, keeps the file name whole, and counts the changed lines', () => {
  const html = renderToStaticMarkup(<DiffView files={files} state="collapsed" />);
  expect(html).toContain(
    '<span class="ui-diff-view__folder">ui/</span><span class="ui-diff-view__name">button.css</span>',
  );
  expect(html).toContain('<span data-kind="add">+2</span> <span data-kind="del">−1</span>');
  const bare = renderToStaticMarkup(<DiffView files={[{ path: 'README.md', lines: [] }]} />);
  expect(bare).not.toContain('ui-diff-view__folder');
});

test('a changed line says so in words, a kept one does not', () => {
  const html = renderToStaticMarkup(
    <DiffView files={files.slice(0, 1)} addedLabel="Added" removedLabel="Removed" />,
  );
  expect(html.match(/class="ui-vh"/g)).toHaveLength(2);
  expect(html).toContain('<span class="ui-vh">Added</span>');
  expect(html).toContain('<span class="ui-vh">Removed</span>');
});

test('the whole markup is the registry markup, unified, split and collapsed', () => {
  for (const v of registryVariants('diff-view')) {
    const got = renderToStaticMarkup(<DiffView files={files} {...v.changed} />);
    // React writes the boolean attribute as hidden=""; the registry as hidden
    expect(got.replace(/hidden=""/g, 'hidden')).toBe(v.html);
  }
});
