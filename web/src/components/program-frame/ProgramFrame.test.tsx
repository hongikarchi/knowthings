import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { ProgramFrame } from './ProgramFrame';

test('the menu marks the open place and the panel is there only when something is opened', () => {
  const places = [
    { id: 'a', label: '묻기' },
    { id: 'b', label: '프로젝트' },
  ];
  const html = (panel?: string) =>
    renderToStaticMarkup(
      <ProgramFrame name="알것" places={places} place="b" onPlace={() => {}} panel={panel}>
        화면
      </ProgramFrame>,
    );
  expect(html()).toMatch(/aria-selected="true"[^>]*>프로젝트/);
  expect(html()).not.toContain('role="dialog"');
  expect(html('내용')).toContain('role="dialog"');
});
