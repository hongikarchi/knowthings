import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { ProgramFrame } from './ProgramFrame';

test('in a narrow window the menu starts as icons', () => {
  // drawn without a window, every width question is answered "no": the narrow form
  const html = renderToStaticMarkup(
    <ProgramFrame
      program="test"
      items={[{ id: 'a', label: '묻기', icon: 'message', onSelect: () => {} }]}
      foot={{ person: '홍길동', note: '12월 14일까지의 자료', onSettings: () => {} }}
      place="a"
    >
      화면
    </ProgramFrame>,
  );
  expect(html).toContain('메뉴 펼치기');
  expect(html).not.toContain('메뉴 접기');
});
