import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { partsPointer, schema } from '../shared/contracts.ts';
import { diagnostics } from './diagnostics.ts';

test('daily diagnostics survive restart offline, exclude content and replay once', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'reader-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const folder = join(home, 'share');
  const report = diagnostics(home, () => folder);
  report.copy(true, 'documents', 123, 2);
  report.copy(false, 'search', 456, 3);
  const turn = report.question('example-1');
  turn.step('search');
  turn.step('write');
  turn.step('check');
  const answer = {
    status: 'answered',
    ai_program: 'codex',
    question: 'private',
    sentences: ['private'],
  };
  turn.finish(answer);
  const late = report.question('example-2');
  late.attempt('claude');
  late.finish({ status: 'ai_late', ai_program: null });
  report.question('example-3').finish({ status: 'ai_failed', ai_program: null });
  report.error(Object.assign(new Error('private\n    at C:\\private.ts:1:2'), { code: 'private' }));
  await report.sync();
  const data = await report.export();
  assert.doesNotMatch(data, /private/);
  const rows = data
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  const valid = schema('diagnostics.schema.json');
  for (const row of rows) assert.ok(valid(row));
  assert.ok(!valid({ ...rows[0], event: { ...rows[0].event, text: 'private' } }));
  const events = rows.map(({ event }) => event);
  assert.deepEqual(
    events.slice(0, 2).map((e) => e.first),
    [true, false],
  );
  assert.deepEqual(Object.keys(events[2].seconds), ['prepare', 'search', 'write', 'check']);
  assert.equal(events[2].ai_program, 'codex');
  assert.equal(events[3].ai_program, 'claude');
  assert.deepEqual(
    events.filter((e) => e.kind === 'question').map((e) => e.outcome),
    ['answer', 'timeout', 'error'],
  );
  assert.ok(events.at(-1).stack.length);
  await mkdir(folder);
  await writeFile(join(folder, partsPointer), '{}');
  const restarted = diagnostics(home, () => folder);
  await restarted.sync();
  await restarted.sync();
  const files = await readdir(join(folder, 'diagnostics'));
  assert.equal(files.length, 1);
  assert.match(files[0], /^\d{4}-\d{2}-\d{2}_.+\.jsonl$/);
  assert.equal(await readFile(join(folder, 'diagnostics', files[0]), 'utf8'), data);
});
