import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { join } from 'node:path';
import { coreFailed, notFound } from '../shared/contracts.ts';
import type { Call } from '../shared/core.ts';
import { read, save } from '../shared/settings.ts';

const empty = {
  state: 'none',
  step: 'list',
  files_done: 0,
  files_to_do: 0,
  seconds_left: 0,
  read: 0,
  failed: [],
};

function spaceError(folder: string) {
  try {
    const { bavail, bsize } = fs.statfsSync(folder);
    if (bavail * bsize >= 15 * 1024 ** 3) return;
    return {
      code: 'core_failed',
      message: '작업 드라이브에 15GiB 이상의 여유 공간을 확보한 뒤 다시 시도하세요.',
    };
  } catch {
    return { code: 'core_failed', message: '작업 드라이브의 여유 공간을 확인할 수 없습니다.' };
  }
}

export function updates(home: string, call: Call) {
  const file = join(home, 'update.json');
  const build = process.env.KNOWTHINGS_BUILD ?? home;
  let run = read<Record<string, unknown>>(file, empty);
  if (run.state === 'running') run = { ...run, state: 'stopped', seconds_left: 0 };
  let target: string | undefined;
  let preview: Promise<unknown> | undefined;

  function stop() {
    if (!target) throw notFound;
    return call('stop', { target_id: target });
  }

  function start(dry = false) {
    if (target || (preview && !dry))
      throw { code: 'update_running', message: '이미 업데이트를 진행하고 있습니다.' };
    if (dry) {
      return (preview ??= call('update_database', { dry_run: true }).finally(() => {
        preview = undefined;
      }));
    }
    let error = spaceError(build);
    if (error) throw error;
    run = { ...empty, state: 'running' };
    save(file, run);
    target = randomUUID();
    const timer = setInterval(() => {
      if (error) return;
      error = spaceError(build);
      if (error)
        void stop().catch(() => {
          error = undefined;
        });
    }, 1000);
    // Only the plan belongs to the HTTP request. Keep consuming snapshots after disconnect.
    const plan = Promise.withResolvers<unknown>();
    function finish(result: Record<string, unknown>) {
      clearInterval(timer);
      target = undefined;
      // Publication can win the race with a stop. Respect its terminal result.
      run = error && result.state === 'stopped' ? { ...result, state: 'failed', error } : result;
      // A stop during listing can arrive before the plan.
      plan.reject(run.error ?? { code: 'stopped', message: '업데이트를 멈췄습니다.' });
      save(file, run);
    }
    void call<Record<string, unknown>>(
      'update_database',
      { dry_run: false },
      (value) => {
        if (value.dry_run === false) plan.resolve(value);
        else run = value;
      },
      target,
    )
      .then(finish, (error) => {
        finish({ ...run, state: 'failed', seconds_left: 0, error: error ?? coreFailed });
      })
      .catch(() => console.error('업데이트 결과를 저장할 수 없습니다.'));
    return plan.promise;
  }

  return {
    start,
    current: () => run,
    stop,
  };
}
