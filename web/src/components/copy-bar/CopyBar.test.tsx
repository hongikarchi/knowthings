import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CopyBar } from './CopyBar';

test('the data and the meaning model have their own words', () => {
  const html = (what: 'documents' | 'search') =>
    renderToStaticMarkup(<CopyBar what={what} percent={40} />);
  expect(html('documents')).toContain('자료 받기');
  expect(html('search')).toContain('검색에 필요한 파일 받기');
  expect(html('search')).toContain('40%');
});
