import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { ProgramMenu } from './ProgramMenu';

const menu = (folded: boolean) =>
  renderToStaticMarkup(
    <ProgramMenu
      items={[{ id: 'bad', label: '나쁜 답', icon: 'thumb-down', count: 3, onSelect: () => {} }]}
      foot={{ person: '홍길동', note: '12월 14일까지의 자료', onSettings: () => {} }}
      place="bad"
      folded={folded}
      onFold={() => {}}
    >
      지난 대화 목록
    </ProgramMenu>,
  );

test('folded, every place keeps its name for the pointer and a screen reader', () => {
  const html = menu(true);
  for (const name of ['메뉴 펼치기', '나쁜 답 3개', '설정, 홍길동, 12월 14일까지의 자료']) {
    expect(html).toContain(`aria-label="${name}"`);
    expect(html).toContain(`title="${name}"`);
  }
  expect(html).not.toContain('지난 대화 목록');
});

test('unfolded, the menu holds the list under its places and the person at its foot', () => {
  const html = menu(false);
  expect(html).toContain('지난 대화 목록');
  expect(html).toContain('메뉴 접기');
  expect(html).toMatch(/>홍길동<[\s\S]*>12월 14일까지의 자료</);
});
