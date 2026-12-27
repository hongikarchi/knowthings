import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import fs from 'node:fs';
import fsp, { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { zstdCompressSync } from 'node:zlib';
import type { Call } from '../shared/core.ts';
import { pointerFile, schema } from '../shared/contracts.ts';
import { database } from './database.ts';
import { diagnostics } from './diagnostics.ts';

const sha = (data: Buffer) => hash('sha256', data);
async function fixture(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), 'blocks-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const metrics = diagnostics(folder, () => '');
  const core = { fails: false };
  const call: Call = async <T>(_op: string, files: any) => {
    if (core.fails) throw { code: 'core_failed' };
    return { database_version: basename(files.database_file) } as T;
  };
  const reader = () => database(folder, call, metrics);
  const model = { name: 'model', sha256: sha(Buffer.from('model')) };
  await writeFile(join(folder, model.name), 'model');
  const pack = (id: number) => join(folder, `pack-${id}.zst`);
  // One frame per pack to exercise multiple generations and non-zero offsets.
  async function publish(name: string, ids: number[]) {
    const chunks = ids.map((id) => Buffer.alloc(65536, id));
    const data = Buffer.concat(chunks);
    const file = { name, sha256: sha(data) };
    const frames = chunks.map((b) => zstdCompressSync(b));
    const manifest = JSON.stringify({
      sha256: file.sha256,
      size: data.length,
      blocks: ids.map((id, i) => [sha(chunks[i]), String(id), 1, frames[i].length]),
    });
    for (const [i, id] of ids.entries())
      await writeFile(pack(id), Buffer.concat([Buffer.alloc(1), frames[i]]));
    await writeFile(join(folder, name), data);
    await writeFile(join(folder, name + '.blocks.json'), manifest);
    await writeFile(join(folder, pointerFile), JSON.stringify({ database: file, model }));
    return { data, meta: manifest.length, frame: frames[0].length };
  }
  async function received() {
    const rows = (await metrics.export())
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s).event);
    return rows.filter((e) => e.what === 'documents').map((e) => e.bytes);
  }
  return { folder, reader, publish, pack, received, core };
}

test('first, changed and skipped versions use only missing frames, even after moving blocks', async (t) => {
  const { folder, reader, publish, received } = await fixture(t);
  const db = reader();
  const first = await publish('v1', [1, 2, 1]);
  await db.update(folder);
  const second = await publish('v2', [2, 1, 3]);
  await db.update(folder);
  await publish('v3', [2, 4, 3]);
  const fourth = await publish('v4', [2, 4, 5]);
  await db.update(folder);
  assert.deepEqual(await received(), [
    first.meta + 2 * first.frame,
    second.meta + second.frame,
    fourth.meta + 2 * fourth.frame,
  ]);
  assert.deepEqual(await readFile(join(folder, 'copies', 'v4')), fourth.data);
});

test('disconnect leaves checked frames for a fresh process, which skips the first pack', async (t) => {
  const { folder, reader, publish, received, pack } = await fixture(t);
  const { data, meta, frame } = await publish('v1', [1, 2, 3]);
  let reads = 0;
  await assert.rejects(
    reader().update(folder, (p) => {
      if (p.what === 'documents' && p.percent && ++reads === 3)
        throw Object.assign(new Error(), { code: 'ECONNRESET' });
    }),
    { code: 'no_server' },
  );
  await rm(pack(1));
  await reader().update(folder);
  assert.deepEqual(await received(), [meta + 2 * frame]);
  assert.deepEqual(await readFile(join(folder, 'copies', 'v1')), data);
});

test('bad frames, missing sidecars and invalid pack names fall back to the checked whole', async (t) => {
  const { folder, reader, publish, received, pack } = await fixture(t);
  const db = reader();
  const { data, meta, frame } = await publish('v1', [1]);
  await writeFile(pack(1), Buffer.alloc(frame + 1));
  await db.update(folder);
  await publish('v2', [2]);
  await rm(join(folder, 'v2.blocks.json'));
  await db.update(folder);
  await publish('v3', [3]);
  const path = join(folder, 'v3.blocks.json');
  const bad = (await readFile(path, 'utf8')).replace('"3"', '"../3"');
  await writeFile(path, bad);
  await db.update(folder);
  assert.deepEqual(await received(), [
    meta + frame + data.length,
    data.length,
    bad.length + data.length,
  ]);
});

test('legacy copy resumes a prefix and retries from zero if the prefix was stale', async (t) => {
  const { folder, reader, publish, received } = await fixture(t);
  const db = reader();
  await mkdir(join(folder, 'copies'));
  const part = join(folder, 'copies', '.documents.part');
  for (const name of ['v1', 'v2']) {
    const { data } = await publish(name, [1, 2]);
    await rm(join(folder, name + '.blocks.json'));
    await writeFile(part, name === 'v1' ? data.subarray(0, 65536) : Buffer.alloc(65536));
    await db.update(folder);
    assert.deepEqual(await readFile(join(folder, 'copies', name)), data);
  }
  assert.deepEqual(await received(), [65536, 3 * 65536]);
});

test('failed model copy preserves the finished database for the next start', async (t) => {
  const { folder, reader, publish, received, pack } = await fixture(t);
  const { meta, frame } = await publish('v1', [1]);
  await rm(join(folder, 'model'));
  await assert.rejects(reader().update(folder), { code: 'no_server' });
  await rm(pack(1));
  await writeFile(join(folder, 'model'), 'model');
  await reader().update(folder);
  assert.deepEqual(await received(), [meta + frame, meta]);
});

test('a share that disappears mid-copy costs no received frame', async (t) => {
  const { folder, reader, publish, received, pack } = await fixture(t);
  const { data, meta, frame } = await publish('v1', [1, 2, 3]);
  const away = [join(folder, 'v1'), pack(2), pack(3)];
  let reads = 0;
  const gone = reader().update(folder, (p) => {
    if (p.what === 'documents' && p.percent && ++reads === 2)
      for (const f of away) fs.renameSync(f, f + '.away');
  });
  await assert.rejects(gone, { code: 'no_server' });
  for (const f of away) await rename(f + '.away', f);
  await rm(pack(1));
  await reader().update(folder);
  assert.deepEqual(await received(), [meta + 2 * frame]);
  assert.deepEqual(await readFile(join(folder, 'copies', 'v1')), data);
});

test('a switch that fails or is cut off receives no frame again and leaves no file behind', async (t) => {
  const { folder, reader, publish, received, core } = await fixture(t);
  const { meta, frame } = await publish('v1', [1]);
  core.fails = true;
  await assert.rejects(reader().update(folder), { code: 'core_failed' });
  core.fails = false;
  await reader().update(folder);
  // Killed after the files got their names, before the manifest was saved.
  await rm(join(folder, 'versions.json'));
  await reader().update(folder);
  assert.deepEqual(await received(), [meta + frame, meta, meta]);
  await rm(join(folder, 'versions.json'));
  await publish('v2', [2]);
  await reader().update(folder);
  assert.deepEqual((await readdir(join(folder, 'copies'))).sort(), ['model', 'v2']);
});

test('a full disk is named, before receiving when it can be known, and gets its space back', async (t) => {
  const { folder, reader, publish, received } = await fixture(t);
  const { data } = await publish('v1', [1, 2]);
  let free = data.length - 1;
  t.mock.method(fsp, 'statfs', async () => ({ bsize: 1, bavail: free }));
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const full = { code: 'no_space', message: /공간/ };
  const progress: unknown[] = [];
  await assert.rejects(
    reader().update(folder, (p) => progress.push(p.percent)),
    full,
  );
  assert.deepEqual(progress, [0]);
  free = data.length;
  await assert.rejects(
    reader().update(folder, (p) => {
      if (p.percent) throw Object.assign(new Error(), { code: 'ENOSPC' });
    }),
    full,
  );
  assert.deepEqual(await readdir(join(folder, 'copies')), []);
  await reader().update(folder);
  assert.equal((await received()).length, 1);
});

test('minutes left follow the outstanding compressed bytes and disappear on completion', async (t) => {
  const { folder, reader, publish } = await fixture(t);
  await publish('v1', [1, 2, 3]);
  const db = reader();
  const valid = schema('reader.openapi.json#/components/schemas/CopyProgress');
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const minutes: unknown[] = [];
  await db.update(folder, (p) => {
    now += 61000;
    assert.ok(valid(p));
    assert.deepEqual(db.state().progress, p);
    if (p.what === 'documents' && p.minutes_left) minutes.push(p.minutes_left);
    if (p.percent === 100) assert.equal(p.minutes_left, undefined);
  });
  assert.deepEqual(minutes, [3, 2]);
});
