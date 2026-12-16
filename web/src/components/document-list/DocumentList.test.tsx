import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { referenceOf } from '../../lib/sample/archive';
import { DocumentList } from './DocumentList';

test('a row says the project, the kind and the date as exactly as it is known', () => {
  const html = renderToStaticMarkup(
    <DocumentList heading="출처" documents={[referenceOf(201)]} onOpen={() => {}} />,
  );
  expect(html).toContain('라마바 사옥 · 제안서 · 2022년 5월');
});
