import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Workspace } from './Workspace';

// drawn without a window, every width question is answered "no": the narrow form
const html = (props: Partial<Parameters<typeof Workspace>[0]>) =>
  renderToStaticMarkup(
    <Workspace label="출처 2개" {...props}>
      대화
    </Workspace>,
  );

test('a screen without material has no right column and no button for one', () => {
  expect(html({})).toContain('data-column="none"');
  expect(html({})).not.toContain('펼치기');
});

test('in a narrow window the column waits behind its button, and an opened document lies over the screen', () => {
  const material = () => '자료';
  expect(html({ material })).toContain('출처 2개 펼치기');
  expect(html({ material })).not.toContain('role="dialog"');
  expect(html({ material, onClose: () => {} })).toContain('role="dialog"');
});
