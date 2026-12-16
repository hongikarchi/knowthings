import { afterEach, expect, test, vi } from 'vitest';
import { serverKeeper } from './server-keeper';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('posts a preview and an explicit no-answer decision to the keeper', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ dry_run: true }))
    .mockResolvedValueOnce(Response.json({ code: 'not_found' }, { status: 404 }));
  vi.stubGlobal('fetch', fetch);
  await expect(serverKeeper.update_database({ dry_run: true })).resolves.toEqual({ dry_run: true });
  const decision = { question_id: 'a', doc_id: null };
  await expect(serverKeeper.update_bad_answer(decision)).rejects.toEqual({ code: 'not_found' });
  expect(fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body)])).toEqual([
    ['/api/update_database', { dry_run: true }],
    ['/api/update_bad_answer', decision],
  ]);
});
