import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { SignedIn } from './SignedIn';

test('the program that is signed in is named, and without one it says what to do', () => {
  const html = (ai_program: 'claude' | 'codex' | null) =>
    renderToStaticMarkup(<SignedIn connection={{ ai_program, file_server: true }} />);
  expect(html('codex')).toContain('Codex에 로그인되어 있습니다');
  expect(html(null)).toContain('프로그램을 열어 로그인하세요');
  expect(renderToStaticMarkup(<SignedIn connection={null} />)).toContain('확인하는 중');
});
