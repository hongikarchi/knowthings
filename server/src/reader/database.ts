import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Call, Progress } from '../shared/core.ts';
import { coreFailed, noServer, validPointer } from '../shared/contracts.ts';
import { read, save } from '../shared/settings.ts';
import type { diagnostics } from './diagnostics.ts';

type Published = { name: string; sha256: string };
type Pointer = { database: Published; model: Published };
type State = {
  database_version: string | null;
  read_up_to: string | null;
  built_at: string | null;
};

async function pointer(folder: string): Promise<Pointer> {
  if (!folder) throw noServer;
  const info = JSON.parse(
    (await readFile(join(folder, 'current.json'), 'utf8')).replace(/^\uFEFF/, ''),
  );
  if (!validPointer(info)) throw noServer;
  return info as Pointer;
}

export async function reachable(folder: string) {
  return pointer(folder).then(
    () => true,
    () => false,
  );
}

async function copy(
  source: string,
  dest: string,
  file: Published,
  report: (percent: number) => void,
) {
  const size = (await stat(join(source, file.name))).size;
  const stream = createReadStream(join(source, file.name), { highWaterMark: 1024 * 1024 });
  const hash = createHash('sha256');
  let last = 0;
  const tmp = join(dirname(dest), '.part');
  try {
    stream.on('data', (chunk) => {
      hash.update(chunk);
      const percent = Math.min(99, Math.floor((100 * stream.bytesRead) / size));
      if (percent > last) report((last = percent));
    });
    await pipeline(stream, createWriteStream(tmp));
    if (hash.digest('hex') !== file.sha256)
      throw { code: 'no_server', message: '받은 파일이 원본과 달라서 자료를 바꾸지 않았습니다.' };
    await rename(tmp, dest);
    return stream.bytesRead;
  } finally {
    stream.destroy();
    await rm(tmp, { force: true });
  }
}

export function database(home: string, call: Call, metrics?: ReturnType<typeof diagnostics>) {
  const manifest = join(home, 'versions.json');
  let versions = read<Pointer[]>(manifest, []).filter((v) => validPointer(v));
  let active: State = { database_version: null, built_at: null, read_up_to: null };
  let copying: string | null = null;
  let progress: Record<string, unknown> | null = null;
  const state = () => ({ ...active, copying, progress });
  const listeners = new Set<Progress>();
  const local = (f: Published) => join(home, 'copies', f.name);
  const open = (v: Pointer) =>
    call<State>('open_database', { database_file: local(v.database), model_file: local(v.model) });
  // Open the retained version first so that citations from before a restart still resolve.
  async function restore() {
    active = { database_version: null, built_at: null, read_up_to: null };
    for (const v of versions.toReversed()) {
      try {
        active = await open(v);
      } catch (error) {
        metrics?.error(error);
        /* An unreadable copy can be replaced by the next refresh. */
      }
    }
  }
  async function refresh(folder: string) {
    const v = await pointer(folder).catch(() => {
      throw noServer;
    });
    if (v.database.name.toLowerCase() === v.model.name.toLowerCase()) throw noServer;
    const known = versions.flatMap((p) => [p.database, p.model]);
    for (const file of [v.database, v.model]) {
      if (
        known.some(
          (k) =>
            k.name.toLowerCase() === file.name.toLowerCase() &&
            (k.name !== file.name || k.sha256 !== file.sha256),
        )
      )
        throw noServer;
    }
    if (v.database.name === active.database_version && versions[0]?.model.name === v.model.name)
      return state();
    await mkdir(join(home, 'copies'), { recursive: true });
    copying = v.database.name;
    const added: string[] = [];
    try {
      for (const [what, file] of [
        ['documents', v.database],
        ['search', v.model],
      ] as const) {
        const report = (percent: number) => {
          progress = { what, percent };
          listeners.forEach((fn) => fn(progress!));
        };
        report(0);
        const present =
          known.some((k) => k.name === file.name) &&
          (await access(local(file)).then(
            () => true,
            () => false,
          ));
        if (!present) {
          const start = performance.now();
          const bytes = await copy(folder, local(file), file, report).catch((e) => {
            throw e.code === 'no_server' ? e : noServer;
          });
          metrics?.copy(!versions.length, what, bytes, (performance.now() - start) / 1000);
          added.push(local(file));
        }
        report(100);
      }
      const next = await open(v);
      if (next.database_version !== v.database.name) throw coreFailed;
      const previous = versions.find(
        (p) => p.database.name === active.database_version && p.database.name !== v.database.name,
      );
      versions = previous ? [v, previous] : [v];
      active = next;
      added.length = 0;
      save(manifest, versions);
      for (const f of known) {
        if (!versions.some((p) => p.database.name === f.name || p.model.name === f.name))
          await rm(local(f), { force: true }).catch(() => {});
      }
    } finally {
      copying = null;
      progress = null;
      for (const path of added) await rm(path, { force: true }).catch(() => {});
    }
    return state();
  }
  let running: Promise<ReturnType<typeof state>> | undefined;
  async function update(folder: string | (() => Promise<string>), notify?: Progress) {
    if (notify) {
      listeners.add(notify);
      if (progress) notify(progress);
    }
    try {
      running ??= (typeof folder === 'string' ? refresh(folder) : folder().then(refresh))
        .catch((e) => {
          metrics?.error(e);
          throw e;
        })
        .finally(() => {
          running = undefined;
        });
      return await running;
    } finally {
      if (notify) listeners.delete(notify);
    }
  }
  return { state, restore, update, busy: () => !!running };
}
