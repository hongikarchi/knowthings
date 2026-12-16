import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { itemText, MarkdownView, TASK_BOXES } from './MarkdownView';

const body = (html: string) => html.replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '');

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="markdown-view" is the registry's hook for UI.part, which names bare tasks; in React the component does
  // that itself. The registry writes the shown state on the first task, not on the root, and so does the component.
  expect(
    matchRegistry('markdown-view', (p) => <MarkdownView html="<p>글</p>" {...p} />, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test("the renderer's HTML is put in as it is, the registry's root around it", () => {
  const v = registryVariants('markdown-view')[0]!;
  const got = renderToStaticMarkup(<MarkdownView html={body(v.html)} />);
  expect(got).toBe(v.html.replace(' data-ui="markdown-view"', ''));
});

test('React content goes inside the root', () => {
  expect(
    renderToStaticMarkup(
      <MarkdownView density="compact" tasks="read-only">
        <p>내일 회의</p>
      </MarkdownView>,
    ),
  ).toBe(
    '<div class="ui-markdown-view" data-density="compact" data-tasks="read-only"><p>내일 회의</p></div>',
  );
});

// The node tests have no DOM, so the live parts (the change listener, putting a box back in html mode, focus, naming
// and enabling the boxes) are not run here; their pure pieces are.
test("a bare task is named after its item's own text, up to its sub-list", () => {
  const node = (nodeName: string, textContent: string) => ({ nodeName, textContent });
  expect(itemText([node('INPUT', ''), node('#text', ' 자료 모으기 '), node('UL', '사진')])).toBe(
    '자료 모으기',
  );
  expect(itemText([node('INPUT', ''), node('ol', '1')])).toBe('');
});

test("the tasks are the renderer's boxes only: bare, in a paragraph, or in a label", () => {
  expect(TASK_BOXES.split(', ')).toEqual([
    'li > input[type="checkbox"]',
    'li > p > input[type="checkbox"]',
    'li > label > input[type="checkbox"]',
  ]);
});
