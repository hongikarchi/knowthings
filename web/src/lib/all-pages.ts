/** The rows of every page of a list: `load` is asked with each page's cursor until there is no next one. */
export async function allPages<K extends string, T>(
  rows: K,
  load: (cursor?: string) => Promise<Record<K, T[]> & { next_cursor: string | null }>,
): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | null | undefined;
  while (cursor !== null) {
    const page = await load(cursor);
    all.push(...page[rows]);
    cursor = page.next_cursor;
  }
  return all;
}
