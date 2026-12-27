import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { coreFailed, schema } from '../shared/contracts.ts';
import type { Call, Progress } from '../shared/core.ts';
import { save } from '../shared/settings.ts';
import { keeperApi } from './api.ts';
import { updates } from './updates.ts';

test('resume counts once across attempts and restarts, only for the same folders', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'keeper-progress-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  t.mock.method(fs, 'statfsSync', () => ({ bsize: 1024, bavail: 1024 ** 3 }));
  const settings = {
    archive_folders: [join(home, 'source')],
    publish_folder: join(home, 'out'),
    spreadsheet: '',
  };
  save(join(home, 'settings.json'), settings);
  const previous = {
    state: 'stopped',
    step: 'read',
    files_done: 7,
    files_to_do: 11,
    read: 4,
    partial: ['a.txt'],
    failed: [
      { path: 'b.txt', why: 'empty' },
      { path: 'again.txt', why: 'error' },
    ],
    seconds_left: 0,
  };
  save(join(home, 'update.json'), previous);
  let job: ReturnType<typeof Promise.withResolvers<unknown>>;
  let send: Progress;
  const call: Call = async <T>(op: string, input: any, progress?: Progress) => {
    if (op === 'configure' || input.dry_run) return {} as T;
    job = Promise.withResolvers();
    send = progress!;
    send({ dry_run: false, retry: ['again.txt'] });
    return job.promise as Promise<T>;
  };
  let api = keeperApi(home, home, call, call);
  const use = (op: string, input = {}) => api.handle(op, input, () => {});
  const current = () => use('get_update') as Promise<any>;
  await use('update_database', { dry_run: true });
  assert.deepEqual(await current(), previous);
  await use('update_database');
  assert.equal((await current()).files_done, 7);
  const snapshot = {
    state: 'running',
    step: 'read',
    files_done: 2,
    files_to_do: 5,
    read: 1,
    partial: ['c.txt'],
    failed: [{ path: 'd.txt', why: 'error' }],
    seconds_left: 15,
  };
  send!(snapshot);
  send!(snapshot);
  const total = {
    ...snapshot,
    files_done: 8,
    files_to_do: 11,
    read: 5,
    partial: ['a.txt', 'c.txt'],
    failed: [previous.failed[0], ...snapshot.failed],
  };
  assert.deepEqual(await current(), total);
  job!.reject(coreFailed);
  await new Promise((resolve) => setImmediate(resolve));
  api = keeperApi(home, home, call, call);
  assert.deepEqual(await current(), {
    ...total,
    state: 'failed',
    error: coreFailed,
    seconds_left: 0,
  });
  await use('update_database');
  const done = {
    state: 'done',
    step: 'publish',
    files_done: 3,
    files_to_do: 3,
    read: 3,
    failed: [],
    seconds_left: 0,
  };
  job!.resolve(done);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(await current(), {
    ...total,
    ...done,
    files_done: 11,
    files_to_do: 11,
    read: 8,
    failed: total.failed,
  });
  assert.ok(schema('admin.openapi.json#/components/schemas/UpdateRun')(await current()));
  await use('update_database');
  assert.equal((await current()).files_done, 0);
  job!.resolve(previous);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(await current(), previous);
  await use('update_settings', { ...settings, archive_folders: [join(home, 'other')] });
  api = keeperApi(home, home, call, call);
  assert.equal((await current()).state, 'none');
});

test('low disk space blocks live starts and stops only the current run until space returns', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'keeper-space-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ['setInterval'] });
  let available = 15 * 1024 ** 3 - 1;
  const stat = t.mock.method(fs, 'statfsSync', () => ({ bsize: 1, bavail: available }));
  let target: string | undefined;
  let stops = 0;
  let job: ReturnType<typeof Promise.withResolvers<unknown>>;
  const call: Call = async <T>(op: string, input: any, progress?: Progress, id?: string) => {
    if (op === 'stop') {
      assert.equal(input.target_id, target);
      stops++;
      return {} as T;
    }
    if (input.dry_run) return { dry_run: true } as T;
    target = id;
    job = Promise.withResolvers();
    progress!({ dry_run: false });
    return job.promise as Promise<T>;
  };
  const update = updates(home, call);
  assert.deepEqual(await update.start(true), { dry_run: true });
  assert.equal(stat.mock.callCount(), 0);
  assert.throws(() => update.start(), { code: 'core_failed', message: /15GiB/ });
  assert.equal(target, undefined);
  assert.equal(stat.mock.calls[0].arguments[0], process.env.KNOWTHINGS_BUILD ?? home);
  available++;
  await update.start();
  available--;
  t.mock.timers.tick(3000);
  assert.equal(stops, 1);
  job!.resolve({ state: 'stopped' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(update.current().state, 'failed');
  assert.match((update.current().error as Error).message, /15GiB/);
  available++;
  await update.start();
  available--;
  t.mock.timers.tick(1000);
  job!.resolve({ state: 'done' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(update.current(), { state: 'done' });
  const count = stat.mock.callCount();
  t.mock.timers.tick(1000);
  assert.equal(stat.mock.callCount(), count);
});
