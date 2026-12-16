import { expect, test, vi } from 'vitest';
import { copyText } from './copy';

test('copying uses the clipboard, falls back to the old command, and says false when both fail', async () => {
  const written: string[] = [];
  vi.stubGlobal('navigator', {
    clipboard: { writeText: async (t: string) => void written.push(t) },
  });
  expect(await copyText('자료/a.jpg')).toBe(true);
  expect(written).toEqual(['자료/a.jpg']);

  let appendedTo = '';
  const area = { style: {}, focus() {}, select() {}, parentNode: { removeChild() {} } };
  const fakeDoc = (copies: boolean) => ({
    activeElement: null,
    body: { append: () => (appendedTo = 'body') },
    createElement: () => area,
    execCommand: () => copies,
  });
  vi.stubGlobal('navigator', {
    clipboard: { writeText: async () => Promise.reject(new Error('no')) },
  });
  vi.stubGlobal('document', fakeDoc(true));
  expect(await copyText('자료/a.jpg')).toBe(true);
  expect(appendedTo).toBe('body');
  /* inside an open dialog the field goes into the dialog, since all outside it is inert */
  const dialog = { append: () => (appendedTo = 'dialog') };
  await copyText('자료/a.jpg', { closest: () => dialog } as unknown as Element);
  expect(appendedTo).toBe('dialog');
  vi.stubGlobal('document', fakeDoc(false));
  expect(await copyText('자료/a.jpg')).toBe(false);
  vi.unstubAllGlobals();
});
