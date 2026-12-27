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
  failed: [] as unknown[],
};

type Run = typeof empty & { partial?: string[]; error?: unknown };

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

export function updates(home: string, call: Call, folders = () => '', published = () => {}) {
  const file = join(home, 'update.json');
  const build = process.env.KNOWTHINGS_BUILD ?? home;
  let { scope = folders(), ...run } = read<Run & { scope?: string }>(file, empty);
  if (run.state === 'running') run = { ...run, state: 'stopped', seconds_left: 0 };
  let target: string | undefined;
  let preview: Promise<unknown> | undefined;
  const current = (): Run => (target || scope === folders() ? run : empty);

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
    const last = current();
    let base: Run = last.state === 'stopped' || last.state === 'failed' ? last : empty;
    // The core reports each attempt from zero. Its snapshots already include earlier batches.
    function cumulative(next: Run): Run {
      if (!base.files_done) return next;
      return {
        ...next,
        files_done: base.files_done + next.files_done,
        files_to_do: base.files_done + next.files_to_do,
        read: base.read + next.read,
        failed: base.failed.concat(next.failed),
        partial: [...(base.partial ?? []), ...(next.partial ?? [])],
      };
    }
    scope = folders();
    run = { ...cumulative({ ...empty, state: 'running' }), files_to_do: base.files_to_do };
    save(file, { ...run, scope });
    target = randomUUID();
    const timer = setInterval(() => {
      if (error) return;
      error = spaceError(build);
      if (error)
        void stop().catch(() => {
          error = undefined;
        });
    }, 1000);
    // A failure read again must not count twice. Its new result comes with this attempt.
    function forget(retry: string[] = []) {
      if (!base.files_done) return;
      const again = new Set(retry);
      const failed = (base.failed as { path: string }[]).filter(({ path }) => !again.has(path));
      base = {
        ...base,
        failed,
        files_done: base.files_done - (base.failed.length - failed.length),
      };
    }
    // Only the plan belongs to the HTTP request. Keep consuming snapshots after disconnect.
    const plan = Promise.withResolvers<unknown>();
    function finish(result: Run) {
      clearInterval(timer);
      if (result.state === 'done') published();
      target = undefined;
      // Publication can win the race with a stop. Respect its terminal result.
      run = error && result.state === 'stopped' ? { ...result, state: 'failed', error } : result;
      // A stop during listing can arrive before the plan.
      plan.reject(run.error ?? { code: 'stopped', message: '업데이트를 멈췄습니다.' });
      save(file, { ...run, scope });
    }
    void call<Run>(
      'update_database',
      { dry_run: false },
      (value) => {
        if (value.dry_run === false) {
          forget(value.retry as string[]);
          plan.resolve(value);
        } else run = cumulative(value as Run);
      },
      target,
    )
      .then(
        (result) => finish(cumulative(result)),
        (error) => {
          finish({ ...run, state: 'failed', seconds_left: 0, error: error ?? coreFailed });
        },
      )
      .catch(() => console.error('업데이트 결과를 저장할 수 없습니다.'));
    return plan.promise;
  }

  return {
    start,
    current,
    stop,
  };
}
