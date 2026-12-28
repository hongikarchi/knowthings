import { existsSync } from 'node:fs';
import { readdir, readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Call, Progress } from '../shared/core.ts';
import { coreFailed, noServer, partsPointer, validPointer } from '../shared/contracts.ts';
import type { diagnostics } from './diagnostics.ts';
import { meaningModel } from './model.ts';

type State = {
  database_version: string | null;
  built_at: string | null;
  read_up_to: string | null;
  copying: string | null;
  progress: Record<string, unknown> | null;
  partial?: boolean;
};
type Failure = { code: string; message: string };
const empty: State = {
  database_version: null,
  built_at: null,
  read_up_to: null,
  copying: null,
  progress: null,
};
const noModel: Failure = {
  code: 'no_server',
  message: '의미 모델을 내려받지 못했습니다. 인터넷 연결을 확인해 주세요.',
};

async function pointer(folder: string) {
  const info: unknown = JSON.parse(await readFile(join(folder, partsPointer), 'utf8'));
  if (!validPointer(info)) throw coreFailed;
  return info;
}

/** The data and the meaning model on this PC. The core receives the one, this program the other. */
export function database(
  home: string,
  call: Call,
  address: string,
  metrics?: ReturnType<typeof diagnostics>,
) {
  const models = join(home, 'model');
  // What a reader before the packed parts left. It cannot be opened any more.
  const old = join(home, 'copies');
  let active = empty;
  let loaded = '';
  let download: Pick<State, 'copying' | 'progress'> | undefined;
  let problem: Failure | undefined;
  /** When it is known which version will answer, and when it is open. Neither fails. */
  let known: Promise<unknown> = Promise.resolve();
  let opened = known;
  const quit = new AbortController();
  /** What ends because the program quits has not failed. */
  function failed(error: unknown) {
    if (!quit.signal.aborted) metrics?.error(error);
  }
  const state = () => ({
    ...active,
    ...(!active.progress && download),
    ...(problem && { problem }),
  });
  const listeners = new Set<Progress>();
  function heard() {
    const { progress } = state();
    if (progress) listeners.forEach((fn) => fn(progress));
  }

  async function load(path: string) {
    const model = basename(path);
    if (loaded === model) return;
    await call('load_model', { model, model_file: path });
    loaded = model;
  }

  /** Opens what is on this PC, data and model side by side. What cannot be opened is received again. */
  function restore() {
    [active, loaded] = [empty, ''];
    const first = Promise.withResolvers<void>();
    known = first.promise;
    const data = call<State>('open_database', { home: join(home, 'parts') }, (state) => {
      active = state as State;
      first.resolve();
    })
      .catch((error) => {
        failed(error);
        return empty;
      })
      .then((state) => {
        active = state;
        first.resolve();
      });
    const model = async () => {
      for (const name of await readdir(models).catch(() => []))
        if (name.endsWith('.onnx')) await load(join(models, name));
    };
    opened = Promise.all([data, model().catch(failed)]);
    return opened;
  }

  async function receiveParts(folder: string, arrived: () => void) {
    const first = !active.database_version || !!active.partial;
    const start = performance.now();
    let freed: Promise<void> | undefined;
    // While another program uses a file of the old data, it stays until a later update.
    function free() {
      if (existsSync(old))
        freed ??= rm(old, { recursive: true, force: true }).catch((e) => metrics?.error(e));
      return freed;
    }
    const copy = () =>
      call<{ database: State; received_bytes: number }>('copy_database', { folder }, (value) => {
        // A version can answer now, so nothing needs the old data.
        void free();
        active = value as State;
        arrived();
        heard();
      });
    try {
      const { database, received_bytes } = await copy().catch(async (e) => {
        if (e.code !== 'no_space' || !freed) throw e;
        await freed;
        return copy();
      });
      active = database;
      if (received_bytes)
        metrics?.copy(first, 'documents', received_bytes, (performance.now() - start) / 1000);
      await free();
    } finally {
      active = { ...active, copying: null, progress: null };
    }
  }

  async function receiveModel(folder: string) {
    const { version, model } = await pointer(folder);
    const start = performance.now();
    let from: number | undefined;
    let bytes = 0;
    const path = await meaningModel(models, address, model, quit.signal, (held) => {
      from ??= held;
      bytes = held - from;
      const percent = Math.floor((100 * held) / model.size);
      if (download?.progress?.percent === percent) return;
      const minutes = ((model.size - held) * (performance.now() - start)) / bytes / 60000;
      const minutes_left = bytes ? Math.max(1, Math.ceil(minutes)) : undefined;
      download = { copying: version, progress: { what: 'search', percent, minutes_left } };
      heard();
    })
      .catch((e) => {
        failed(e);
        throw e.code === 'no_space' || e.code === 'core_failed' ? e : noModel;
      })
      .finally(() => {
        download = undefined;
      });
    if (bytes) metrics?.copy(!loaded, 'search', bytes, (performance.now() - start) / 1000);
    await load(path);
    return basename(path);
  }

  async function refresh(folder: string, first: PromiseWithResolvers<void>) {
    if (!folder) throw noServer;
    problem = undefined;
    // Side by side: they come from different places.
    const model = receiveModel(folder);
    const parts = receiveParts(folder, first.resolve);
    parts.then(first.resolve, first.reject);
    const all = await Promise.allSettled([parts, model]);
    // The data tells better than the model why nothing comes.
    for (const result of all) if (result.status === 'rejected') throw result.reason;
    const used = await model;
    for (const name of await readdir(models))
      if (name !== used) await rm(join(models, name), { force: true }).catch(() => {});
  }

  let running: { arrived: Promise<void>; done: Promise<void> } | undefined;
  /**
   * Follows the publication. `arrived` ends when the folder has answered and a version can answer
   * questions, `done` when everything is on this PC.
   */
  function update(locate: () => Promise<string>, notify?: Progress) {
    if (!running) {
      const first = Promise.withResolvers<void>();
      const done = opened
        .then(locate)
        .then((folder) => refresh(folder, first))
        .catch((e) => {
          if (e.code === 'no_space' || e === noModel) problem = e;
          failed(e);
          throw e;
        })
        .finally(() => {
          running = undefined;
        });
      running = { arrived: Promise.race([first.promise, done]), done };
    }
    const { arrived, done } = running;
    if (notify) {
      const { progress } = state();
      if (progress) notify(progress);
      listeners.add(notify);
    }
    return { arrived: arrived.finally(() => notify && listeners.delete(notify)).then(state), done };
  }
  return {
    state,
    known: () => known,
    restore,
    update,
    busy: () => !!running,
    quit: () => quit.abort(),
  };
}
