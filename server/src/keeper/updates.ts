import { randomUUID } from 'node:crypto';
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

export function updates(home: string, call: Call) {
  const file = join(home, 'update.json');
  let run = read<Record<string, unknown>>(file, empty);
  if (run.state === 'running') run = { ...run, state: 'stopped', seconds_left: 0 };
  let target: string | undefined;
  let preview: Promise<unknown> | undefined;

  function start(dry = false) {
    if (target || (preview && !dry))
      throw { code: 'update_running', message: '이미 업데이트를 진행하고 있습니다.' };
    if (dry) {
      return (preview ??= call('update_database', { dry_run: true }).finally(() => {
        preview = undefined;
      }));
    }
    run = { ...empty, state: 'running' };
    save(file, run);
    target = randomUUID();
    // Only the plan belongs to the HTTP request. Keep consuming snapshots after disconnect.
    const plan = Promise.withResolvers<unknown>();
    function finish(result: Record<string, unknown>) {
      target = undefined;
      run = result;
      // A stop during listing can arrive before the plan.
      plan.reject(result.error ?? { code: 'stopped', message: '업데이트를 멈췄습니다.' });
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
    stop() {
      if (!target) throw notFound;
      return call('stop', { target_id: target });
    },
  };
}
