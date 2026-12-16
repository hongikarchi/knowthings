import { expect, test } from 'vitest';
import { nameOf, pressed, sorted, totals } from './archive-table';
import { sampleKeeper } from './sample/keeper';

test('a column sorts largest first, and the other way when pressed again', async () => {
  const { projects } = await sampleKeeper.get_archive();
  const first = pressed({ by: 'name', direction: 'ascending' }, 'not_read');
  expect(nameOf(sorted(projects, first)[0]!)).toBe('가나다 주택');
  expect(nameOf(sorted(projects, pressed(first, 'not_read')).at(-1)!)).toBe('가나다 주택');
});

test('the reasons add up to the files that were not read', async () => {
  const { projects } = await sampleKeeper.get_archive();
  const { files, read, reasons } = totals(projects);
  expect(reasons.reduce((sum, [, n]) => sum + n, 0)).toBe(files - read);
});
