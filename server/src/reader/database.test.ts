import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { hash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { database } from './database.ts';
import { partsPointer } from '../shared/contracts.ts';
import type { Call, Progress } from '../shared/core.ts';

const version = (database_version: string | null, more = {}) => ({
  database_version,
  built_at: database_version && '2026-02-01T12:00:00Z',
  read_up_to: database_version && '2026-02-01',
  copying: null,
  progress: null,
  ...more,
});

test('data and model arrive side by side, and the first part is enough to go on', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'data-'));
  const office = join(home, 'office');
  await mkdir(office);
  const models: Record<string, Buffer> = {};
  let online = false;
  const server = createServer((request, reply) => {
    const model = online && models[basename(request.url!)];
    if (model) reply.end(model);
    else reply.writeHead(404).end();
  }).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await rm(home, { recursive: true, force: true });
  });
  async function publish(name: string, model: string) {
    const packed = (models[model + '.onnx.zst'] = zstdCompressSync(Buffer.from(model)));
    const file = {
      name: model + '.onnx.zst',
      size: packed.length,
      sha256: hash('sha256', packed),
    };
    const pointer = { version: name, sha256: '0'.repeat(64), model: file };
    await writeFile(join(office, partsPointer), JSON.stringify(pointer));
  }

  const calls: string[] = [];
  let held: string | null = null;
  let copy: (say: Progress) => Promise<unknown>;
  const call: Call = async <T>(op: string, input: any, progress?: Progress) => {
    calls.push(op === 'load_model' ? input.model : op);
    if (op === 'open_database') {
      assert.equal(input.home, join(home, 'parts'));
      return version(held) as T;
    }
    if (op === 'load_model') return {} as T;
    assert.equal(input.folder, office);
    return copy(progress!) as T;
  };
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const db = database(home, call, address);
  const locate = async () => office;
  await db.restore();
  await mkdir(join(home, 'copies'));
  await publish('v1', 'm1');

  // The first part is here: the request ends, the copy goes on, and the old data makes room.
  let finish!: () => void;
  copy = async (say) => {
    say(
      version('v1', { partial: true, copying: 'v1', progress: { what: 'documents', percent: 9 } }),
    );
    await new Promise<void>((resolve) => (finish = resolve));
    held = 'v1';
    return { database: version('v1'), received_bytes: 5 };
  };
  const seen: unknown[] = [];
  const first = db.update(locate, (p) => seen.push(p.what));
  assert.equal(db.update(locate).done, first.done);
  const state = await first.arrived;
  assert.deepEqual([state.database_version, state.partial], ['v1', true]);
  assert.ok(db.busy() && seen.includes('documents'));
  finish();
  // The model could not be downloaded. That is said, and the data stays.
  await assert.rejects(first.done, { code: 'no_server', message: /의미 모델/ });
  assert.equal(db.busy(), false);
  assert.equal(db.state().problem?.code, 'no_server');
  assert.equal(db.state().copying, null);
  assert.ok(!existsSync(join(home, 'copies')));

  online = true;
  copy = async () => ({ database: version('v1'), received_bytes: 0 });
  await db.update(locate).done;
  assert.equal(calls.at(-1), 'm1.onnx');
  assert.equal(db.state().problem, undefined);

  // Another model takes the place of the one before.
  await publish('v2', 'm2');
  copy = async () => ({ database: version('v2'), received_bytes: 1 });
  await db.update(locate).done;
  assert.equal(db.state().database_version, 'v2');
  assert.deepEqual(await readdir(join(home, 'model')), ['m2.onnx']);

  // A full disk is said with what is missing, and what is there stays in use.
  copy = async () => Promise.reject({ code: 'no_space', message: '1GB' });
  const full = db.update(locate);
  full.done.catch(() => {});
  await assert.rejects(full.arrived, { code: 'no_space' });
  await assert.rejects(full.done, { code: 'no_space' });
  assert.deepEqual(
    [db.state().database_version, db.state().problem],
    ['v2', { code: 'no_space', message: '1GB' }],
  );
  await assert.rejects(db.update(async () => '').arrived, { code: 'no_server' });

  held = 'v2';
  calls.length = 0;
  const again = database(home, call, address);
  await again.restore();
  assert.deepEqual(calls, ['open_database', 'm2.onnx']);
  assert.equal(again.state().database_version, 'v2');
});

test('data and model open side by side, and which data it is comes first', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'open-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  await mkdir(join(home, 'model'));
  await writeFile(join(home, 'model', 'm1.onnx'), '');
  const asked = new Map<string, () => void>();
  const call: Call = async <T>(op: string, _input: unknown, progress?: Progress) => {
    if (op === 'open_database') progress!(version('v1'));
    await new Promise<void>((resolve) => asked.set(op, resolve));
    return version('v1') as T;
  };
  const db = database(home, call, '');
  const opened = db.restore();
  let located = false;
  const update = db.update(async () => ((located = true), ''));
  update.arrived.catch(() => {});
  await db.known();
  assert.equal(db.state().database_version, 'v1');
  while (asked.size < 2) await new Promise(setImmediate);
  assert.equal(located, false);
  asked.forEach((finish) => finish());
  await opened;
  await assert.rejects(update.done, { code: 'no_server' });
  assert.ok(located);
});

test('old data makes room when the disk is too small for both', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'room-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  await mkdir(join(home, 'copies'));
  await writeFile(join(home, partsPointer), '{}');
  let tries = 0;
  const call: Call = async <T>(op: string, _input: unknown, progress?: Progress) => {
    assert.equal(op, 'copy_database');
    if (tries++) assert.ok(!existsSync(join(home, 'copies')));
    progress!(
      version('v1', { partial: true, copying: 'v1', progress: { what: 'documents', percent: 1 } }),
    );
    if (tries === 1) throw { code: 'no_space', message: '1GB' };
    return { database: version('v1'), received_bytes: 1 } as T;
  };
  const db = database(home, call, '');
  // The pointer above names no model, which ends the rest.
  await assert.rejects(db.update(async () => home).done, { code: 'core_failed' });
  assert.equal(tries, 2);
  assert.equal(db.state().database_version, 'v1');
});

test('old data in use by another program stays until a later update', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'busy-'));
  const old = join(home, 'copies');
  await mkdir(old);
  await writeFile(join(home, partsPointer), '{}');
  // Windows does not remove the folder that a program works in.
  const wait = 'process.stdin.resume(); console.log()';
  const other = spawn(process.execPath, ['-e', wait], {
    cwd: old,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  t.after(async () => {
    other.kill();
    await rm(home, { recursive: true, force: true });
  });
  await once(other.stdout, 'data');
  const reported: string[] = [];
  const metrics = { error: (e: any) => reported.push(e.code), copy() {} };
  let full = true;
  const call: Call = async <T>(_op: string, _input: unknown, progress?: Progress) => {
    const documents = { what: 'documents', percent: 1 };
    if (full) progress!(version('v1', { partial: true, copying: 'v1', progress: documents }));
    if (full) throw { code: 'no_space', message: '1GB' };
    return { database: version('v1'), received_bytes: 0 } as T;
  };
  const db = database(home, call, '', metrics as any);
  await assert.rejects(db.update(async () => home).done, { code: 'no_space' });
  assert.ok(existsSync(old));
  assert.equal(reported[0], 'EBUSY');

  // Everything is on this PC, and nothing more is told of a copy.
  full = false;
  await assert.rejects(db.update(async () => home).done, { code: 'core_failed' });
  assert.ok(existsSync(old));
  other.stdin.end();
  await once(other, 'exit');
  await assert.rejects(db.update(async () => home).done, { code: 'core_failed' });
  assert.ok(!existsSync(old));
});
