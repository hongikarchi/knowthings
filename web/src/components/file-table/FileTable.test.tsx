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
