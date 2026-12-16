import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Call, Progress } from '../shared/core.ts';
import { updates } from './updates.ts';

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
