// The archive screen's sums and the order of its table.
import type { ArchiveProject } from './keeper-types';
import type { Reason } from './reader-types';
import { notRead } from './words';

export type Column = 'name' | 'files' | 'read' | 'not_read';
export interface Order {
  by: Column;
  direction: 'ascending' | 'descending';
}

export const nameOf = (p: ArchiveProject): string =>
  p.project?.name || p.folder_name || '프로젝트 밖의 파일';

const valueOf = (p: ArchiveProject, by: Column): string | number =>
  by === 'name' ? nameOf(p) : by === 'not_read' ? notRead(p.counts) : p.counts[by];

export function sorted(projects: ArchiveProject[], { by, direction }: Order): ArchiveProject[] {
  const way = direction === 'ascending' ? 1 : -1;
  return [...projects].sort((a, b) => {
    const [x, y] = [valueOf(a, by), valueOf(b, by)];
    const order = typeof x === 'string' ? x.localeCompare(String(y), 'ko') : x - Number(y);
    return way * order || nameOf(a).localeCompare(nameOf(b), 'ko');
  });
}

/** Pressing a column's name sorts by it, the largest number or the first name first; again turns it round. */
export const pressed = (order: Order, by: Column): Order =>
  order.by === by
    ? { by, direction: order.direction === 'ascending' ? 'descending' : 'ascending' }
    : { by, direction: by === 'name' ? 'ascending' : 'descending' };

export function totals(projects: ArchiveProject[]) {
  const reasons = new Map<Reason, number>();
  let files = 0;
  let read = 0;
  for (const { counts } of projects) {
    files += counts.files;
    read += counts.read;
    for (const [why, n] of Object.entries(counts.not_read) as [Reason, number][])
      reasons.set(why, (reasons.get(why) ?? 0) + n);
  }
  return { files, read, reasons: [...reasons].sort((a, b) => b[1] - a[1]) };
}
