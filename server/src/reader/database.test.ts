import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, writeFile, readdir, rm } from 'node:fs/promises';
import { database } from './database.ts';
import { pointerFile } from '../shared/contracts.ts';
import type { Call } from '../shared/core.ts';

test('copy verifies both hashes, serves old state through the switch and keeps just one predecessor', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'copy-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const opened: string[] = [];
  const call: Call = async <T>(op: string, files: any) => {
    assert.equal(op, 'open_database');
    const version = basename(files.database_file);
    if (version === 'bad') throw { code: 'core_failed' };
    opened.push(version);
    return {
      database_version: version,
      read_up_to: '2026-02-01',
      built_at: '2026-02-01T12:00:00Z',
    } as T;
  };
  async function file(name: string, text = name) {
    await writeFile(join(root, name), text);
    return { name, sha256: createHash('sha256').update(name).digest('hex') };
  }
  async function publish(name: string, model = 'model', contents = model) {
    const target = { database: await file(name), model: await file(model, contents) };
    await writeFile(join(root, pointerFile), JSON.stringify(target));
  }
  const db = database(root, call);
  await publish('v1');
  await db.update(root);
  await publish('v2', 'corrupt', 'other');
  await assert.rejects(db.update(root), { code: 'no_server' });
  assert.deepEqual(opened, ['v1']);
  await publish('bad');
  await assert.rejects(db.update(root), { code: 'core_failed' });
  assert.equal(db.state().database_version, 'v1');
  assert.equal(db.state().copying, null);
  await publish('v2');
  const parts = new Set();
  await Promise.all([
    db.update(root, (p) => {
      assert.equal(db.state().database_version, 'v1');
      assert.equal(db.state().copying, 'v2');
      parts.add(p.what);
    }),
    db.update(root),
  ]);
  assert.deepEqual([...parts], ['documents', 'search']);
  await publish('v3');
  await db.update(root);
  assert.deepEqual((await readdir(join(root, 'copies'))).sort(), ['model', 'v2', 'v3']);
  await database(root, call).restore();
  assert.deepEqual(opened, ['v1', 'v2', 'v3', 'v2', 'v3']);
});
