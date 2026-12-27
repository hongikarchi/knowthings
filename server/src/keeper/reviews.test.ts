import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { notFound, partsPointer, schema, validLog } from '../shared/contracts.ts';
import type { Call } from '../shared/core.ts';
import { questionLog } from '../shared/log.ts';
import { reviews } from './reviews.ts';

test('review bad answers across PCs in order and append each decision once', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'reviews-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const folder = join(home, 'office');
  const dir = join(folder, 'questions');
  const call: Call = async <T>(op: string, input: any) => {
    if (op === 'list_candidates') {
      assert.equal(input.standalone, '숲은 어디인가요?');
      assert.ok(schema('reader.openapi.json#/components/schemas/QuestionEntry')(input));
      return { documents: [] } as T;
    }
    assert.equal(op, 'get_document');
    assert.equal(input.end_byte, 0);
    if (input.doc_id !== 7) throw notFound;
    return {} as T;
  };
  const api = reviews(home, folder, call);
  const use = (op: string, input = {}) => api.handle(op, input, () => {}) as Promise<any>;
  const list = () => use('list_bad_answers');
  await assert.rejects(list(), { code: 'no_server' });
  await mkdir(folder);
  await writeFile(join(folder, partsPointer), '{}');
  assert.deepEqual(await list(), { entries: [] });
  await mkdir(dir);
  for (const [pc, hour, rating] of [
    ['a', '12', 'bad'],
    ['b', '11', 'bad'],
    ['c', '10', 'good'],
  ]) {
    const base = { pc, person: pc, at: `2026-01-01T${hour}:00:00Z`, question_id: pc };
    const question = {
      ...base,
      kind: 'question',
      conversation_id: pc,
      question: '어디인가요?',
      standalone: '숲은 어디인가요?',
      database_version: 'v1',
      read_up_to: '2026-01-01',
      status: 'no_match',
      ai_program: null,
      sentences: [],
      sources: [],
    };
    const lines = [question, { ...base, kind: 'rating', rating }];
    await writeFile(
      join(dir, `2026-01-01_${pc}.jsonl`),
      lines.map((e) => JSON.stringify(e)).join('\n') + '\n',
    );
  }
  const { entries } = await list();
  assert.deepEqual(
    entries.map((e: any) => e.question_id),
    ['b', 'a'],
  );
  const candidates = (question_id: string) => use('list_candidates', { question_id });
  await assert.rejects(candidates('c'), notFound);
  assert.deepEqual(await candidates('b'), { documents: [] });
  const choose = (question_id: string, doc_id: number | null) =>
    use('update_bad_answer', { question_id, doc_id });
  await assert.rejects(choose('b', 8), notFound);
  const [first, duplicate] = await Promise.allSettled([choose('b', 7), choose('b', null)]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(duplicate.status, 'rejected');
  await assert.rejects(candidates('b'), notFound);
  const last = await choose('a', null);
  await api.sync();
  assert.deepEqual(await list(), { entries: [] });
  const shared = await questionLog(join(home, 'other-pc'), folder).list(true);
  assert.deepEqual(
    shared.map((e) => e.resolution?.doc_id),
    [null, 7, undefined],
  );
  const files = await Promise.all(
    (await readdir(dir)).map((file) => readFile(join(dir, file), 'utf8')),
  );
  const rows = files
    .join('')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .filter((row) => row.kind === 'resolution');
  assert.equal(rows.length, 2);
  assert.equal(rows.find((row) => row.question_id === 'a').at, last.resolution.resolved_at);
  assert.ok(rows.every((row) => validLog(row)));
});
