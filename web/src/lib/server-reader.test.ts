import { afterEach, expect, test, vi } from 'vitest';
import { serverReader } from './server-reader';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('posts JSON to the same origin and preserves the error returned before streaming', async () => {
  const error = { code: 'no_database', message: '자료가 없습니다.' };
  const fetch = vi.fn().mockResolvedValue(Response.json(error, { status: 503 }));
  vi.stubGlobal('fetch', fetch);
  const input = { request_id: 'id', question: '테스트?' };
  await expect(serverReader.create_answer(input)).rejects.toEqual(error);
  expect(fetch).toHaveBeenCalledWith('/api/create_answer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
});

test('delivers progress before the answer, even across a split Korean character', async () => {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  vi.stubGlobal('fetch', async () => new Response(readable));
  const progress = vi.fn();
  const result = serverReader.create_answer({ request_id: 'id', question: '언제?' }, progress);
  const first = new TextEncoder().encode('{"progress":{"step":"search","standalone":"봄"}}\n');
  await writer.write(first.slice(0, -5));
  await writer.write(first.slice(-5));
  await vi.waitFor(() =>
    expect(progress).toHaveBeenCalledWith({ step: 'search', standalone: '봄' }),
  );
  await writer.write(
    new TextEncoder().encode('{"progress":{"step":"check"}}\n{"answer":{"question_id":"q"}}\n'),
  );
  await writer.close();
  await expect(result).resolves.toEqual({ question_id: 'q' });
  expect(progress).toHaveBeenLastCalledWith({ step: 'check' });
});

test('a draft is handed on, and the answer after it ends the question', async () => {
  const lines = '{"draft":{"question_id":"a"}}\n{"answer":{"question_id":"b"}}\n';
  vi.stubGlobal('fetch', async () => new Response(lines));
  const draft = vi.fn();
  const input = { request_id: 'id', question: '언제?' };
  await expect(serverReader.create_answer(input, vi.fn(), draft)).resolves.toEqual({
    question_id: 'b',
  });
  expect(draft).toHaveBeenCalledExactlyOnceWith({ question_id: 'a' });
});

test('reaching 100 percent is not a successful switch when verification fails or disconnects', async () => {
  const progress = '{"progress":{"what":"search","percent":100}}\n';
  const error = { code: 'core_failed', message: '검사에 실패했습니다.' };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(progress + JSON.stringify({ error }) + '\n'))
    .mockResolvedValueOnce(new Response(progress));
  vi.stubGlobal('fetch', fetch);
  await expect(serverReader.copy_database(vi.fn())).rejects.toEqual(error);
  await expect(serverReader.copy_database(vi.fn())).rejects.toThrow(/연결/);
});
