import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { FilePath } from './FilePath';

const path = '자료/2026-12/현장 사진/남쪽 입면.jpg';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry(
      'file-path',
      (p) => (
        <FilePath note="현장에서 찍은 원본" {...p}>
          {path}
        </FilePath>
      ),
      /* data-ui wires the registry's copy behaviour and data-path carries its text; React copies from children */
      { ignoreData: ['ui', 'path'] },
    ),
  ).toEqual([]);
});

test('the path is split into folders, head and extension, and the whole path is the title', () => {
  const html = renderToStaticMarkup(<FilePath>{path}</FilePath>);
  expect(html).toContain('<span class="ui-file-path__dir">자료/2026-12/현장 사진/</span>');
  expect(html).toContain('<span class="ui-file-path__head">남쪽 입면</span>');
  expect(html).toContain('<span class="ui-file-path__tail">.jpg</span>');
  expect(html).toContain(`title="${path}"`);
  expect(html).toContain('aria-label="경로 복사: 남쪽 입면.jpg"');
});

test('a folder keeps its trailing slash with its last name; copied shows the check', () => {
  const html = renderToStaticMarkup(
    <FilePath kind="folder" state="copied">
      자료/2026-12/
    </FilePath>,
  );
  expect(html).toContain('<span class="ui-file-path__head">2026-12</span>');
  expect(html).toContain('aria-label="복사됨"');
});
