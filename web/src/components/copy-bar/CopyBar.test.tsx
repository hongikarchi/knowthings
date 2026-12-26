import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CopyBar } from './CopyBar';

test('each file of the copy has its own words', () => {
  const html = (what: 'documents' | 'search') =>
    renderToStaticMarkup(<CopyBar what={what} percent={40} />);
  expect(html('documents')).toContain('문서 내용 받기');
  expect(html('search')).toContain('검색에 필요한 파일 받기');
  expect(html('search')).toContain('40%');
});
