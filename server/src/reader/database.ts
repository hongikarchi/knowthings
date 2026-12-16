import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Call, Progress } from '../shared/core.ts';
import { coreFailed, noServer, validPointer } from '../shared/contracts.ts';
import { read, save } from '../shared/settings.ts';
import type { diagnostics } from './diagnostics.ts';
import { digest, rebuild } from './blocks.ts';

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
  file: Published,
  previous: string | undefined,
  tmp: string,
  report: (percent: number, minutes_left?: number) => void,
) {
  const path = join(source, file.name);
  const size = (await stat(path)).size;
  let bytes = 0;
  let last = 0;
  let start = performance.now();
  let baseline = 0;
  function received(n: number, left: number) {
    if (!n) {
      // Exclude the local scan from the transfer rate.
      start = performance.now();
      baseline = bytes;
    }
    bytes += n;
    const percent = Math.min(99, Math.floor((100 * bytes) / (bytes + left || 1)));
    if (percent !== last) {
      const elapsed = performance.now() - start;
      last = percent;
      report(
        percent,
        n && left && elapsed >= 1000
          ? Math.ceil((left * elapsed) / (bytes - baseline) / 60000)
          : undefined,
      );
    }
  }
  const result = await rebuild(source, path, file.sha256, size, tmp, previous, received);
  if (result === 'verified') return bytes;
  // Legacy publication: try a saved prefix once. Only the whole hash can validate it.
  let offset =
    result === 'legacy'
      ? await stat(tmp).then(
          (s) => s.size,
          () => 0,
        )
      : 0;
  if (offset > size) offset = 0;
  for (;;) {
    if (!offset || offset < size) {
      received(0, size - offset);
      const stream = createReadStream(path, { start: offset, highWaterMark: 1024 * 1024 });
      stream.on('data', (chunk) => received(chunk.length, size - offset - stream.bytesRead));
      await pipeline(stream, createWriteStream(tmp, { flags: offset ? 'a' : 'w' }));
    }
    if ((await digest(tmp)) === file.sha256) return bytes;
    if (!offset) break;
    offset = 0;
  }
  await rm(tmp, { force: true });
  throw { code: 'no_server', message: '받은 파일이 원본과 달라서 자료를 바꾸지 않았습니다.' };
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
    const staged = new Map<string, string>();
    const added: string[] = [];
    const current = versions.find((p) => p.database.name === active.database_version);
    try {
      for (const [what, file] of [
        ['documents', v.database],
        ['search', v.model],
      ] as const) {
        const report = (percent: number, minutes_left?: number) => {
          progress = { what, percent, minutes_left };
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
          const tmp = join(home, 'copies', '.' + what + '.part');
          const previous =
            current && local(what === 'documents' ? current.database : current.model);
          const bytes = await copy(folder, file, previous, tmp, report).catch((e) => {
            throw e.code === 'no_server' ? e : noServer;
          });
          metrics?.copy(!versions.length, what, bytes, (performance.now() - start) / 1000);
          staged.set(local(file), tmp);
        }
        report(100);
      }
      // Keep both parts resumable until the model and database are ready.
      for (const [dest, tmp] of staged) {
        await rename(tmp, dest);
        added.push(dest);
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
