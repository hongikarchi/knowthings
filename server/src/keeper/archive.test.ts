import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { noServer } from '../shared/contracts.ts';
import type { Call, Progress } from '../shared/core.ts';
import { archive } from './archive.ts';

test('data that cannot be opened is received again', async (t) => {
  const asked: string[] = [];
  const search: Call = async <T>(op: string) => {
    asked.push(op);
    if (op === 'open_database') throw { ...noServer };
    return {} as T;
  };
  const error = t.mock.method(console, 'error', () => {});
  const data = archive('', '', search);
  await data.open('office');
  await data.count();
  assert.deepEqual(asked, ['open_database', 'copy_database', 'count_files']);
  assert.equal(error.mock.callCount(), 1);
});

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('the published version is asked as soon as it can answer, and the model is loaded once', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'archive-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const asked: [string, any][] = [];
  let copy: { say: Progress; end: ReturnType<typeof Promise.withResolvers<unknown>> };
  let version: string | null = null;
  const search: Call = async <T>(op: string, input: any, say?: Progress) => {
    asked.push([op, input]);
    if (op === 'copy_database') {
      copy = { say: say!, end: Promise.withResolvers() };
      return copy.end.promise as Promise<T>;
    }
    if (op === 'count_files' && !version) throw { code: 'no_database', message: '' };
    return { database_version: version } as T;
  };
  const data = archive(home, home, search);
  const seen = async (value: Promise<any>) => {
    let version: string | undefined;
    void value.then((result) => (version = result.database_version));
    await tick();
    return version;
  };

  await data.open('');
  assert.deepEqual(await data.count(), {
    database_version: null,
    built_at: null,
    read_up_to: null,
    projects: [],
  });

  // The first version answers while it arrives.
  data.follow('office');
  const first = data.count();
  assert.equal(await seen(first), undefined);
  version = 'v1';
  copy!.say({ database_version: 'v1', copying: 'v1' });
  assert.equal(await seen(first), 'v1');

  // A later one is waited for, after the copy before it.
  data.follow('office');
  const second = data.count();
  await tick();
  assert.equal(asked.filter(([op]) => op === 'copy_database').length, 1);
  copy!.end.resolve({});
  await tick();
  copy!.say({ database_version: 'v1', copying: 'v2' });
  assert.equal(await seen(second), undefined);
  version = 'v2';
  copy!.end.resolve({});
  assert.equal(await seen(second), 'v2');

  // Without the office's server, what is here answers.
  data.follow('office');
  await tick();
  copy!.end.reject({ ...noServer, message: '' });
  assert.equal(await seen(data.count()), 'v2');

  // A model that is not there is looked for again.
  t.mock.method(console, 'error', () => {});
  await data.candidates('숲은 어디인가요?');
  assert.deepEqual(asked.at(-1), ['search_documents', { question: '숲은 어디인가요?' }]);
  await writeFile(join(home, 'model-1.onnx.zst'), '');
  await data.candidates('숲은 어디인가요?');
  await data.candidates('숲은 어디인가요?');
  assert.deepEqual(
    asked.filter(([op]) => op === 'load_model'),
    [['load_model', { model: 'model-1.onnx', model_file: join(home, 'model-1.onnx') }]],
  );
});
