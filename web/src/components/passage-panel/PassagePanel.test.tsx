import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { PassagePanel } from './PassagePanel';

test('until the document has come the panel says so and offers nothing to open', () => {
  const html = renderToStaticMarkup(
    <PassagePanel
      target={{ doc_id: 101, mark: null }}
      load={() => new Promise(() => {})}
      open={async () => ({})}
      onClose={() => {}}
    />,
  );
  expect(html).toContain('문서를 여는 중');
  expect(html).not.toContain('원본 파일 열기');
});
