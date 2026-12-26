import { expect, test } from 'vitest';
import { allPages } from './all-pages';

test('every page is asked for once, in order, and the rows come as one list', async () => {
  const pages = [
    { files: ['a', 'b'], next_cursor: 'second' },
    { files: ['c'], next_cursor: 'third' },
    { files: [], next_cursor: null },
  ];
  const asked: (string | undefined)[] = [];
  const files = await allPages('files', async (cursor) => pages[asked.push(cursor) - 1]!);
  expect(files).toEqual(['a', 'b', 'c']);
  expect(asked).toEqual([undefined, 'second', 'third']);
});
