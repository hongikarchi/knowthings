import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { filesOf } from '../../lib/sample/archive';
import { FileTable } from './FileTable';

test('a file that was not read says why and cannot be opened', () => {
  const unread = filesOf(1).filter((f) => f.reason === 'photograph');
  const html = renderToStaticMarkup(<FileTable files={unread} onOpen={() => {}} />);
  expect(html).toContain('읽지 않음: 사진');
  expect(html).not.toContain(`<button type="button">${unread[0]!.name}`);
});

test('a partial read is marked but is still available', () => {
  const file = filesOf(1).find((f) => f.state === 'read')!;
  const html = renderToStaticMarkup(
    <FileTable files={[file]} partial={new Set([file.path])} onOpen={() => {}} />,
  );
  expect(html).toContain('일부만 읽음');
  expect(html).toContain('읽음 1');
  expect(html).toContain(`<button type="button">${file.name}`);
});

test('a large project shows totals for all files without rendering every row', () => {
  const file = filesOf(1)[0]!;
  const files = Array.from({ length: 201 }, (_, i) => ({ ...file, file_id: i + 1 }));
  const html = renderToStaticMarkup(<FileTable files={files} onOpen={() => {}} />);
  expect(html).toContain('전체 201');
  expect(html).toContain('파일 더 보기');
  expect(html.match(/scope="row"/g)).toHaveLength(200);
});
