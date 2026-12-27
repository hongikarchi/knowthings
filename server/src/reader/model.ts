import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createZstdDecompress } from 'node:zlib';
import { noSpace } from '../shared/contracts.ts';

/** As the pointer of the parts names it (`contracts/parts.schema.json`). */
type ModelFile = { name: string; size: number; sha256: string };
type Report = (received: number) => void;

const damaged = {
  code: 'core_failed',
  message: '받은 의미 모델이 원본과 다릅니다. 관리자에게 알려 주세요.',
};

const size = (path: string) =>
  stat(path).then(
    (s) => s.size,
    () => 0,
  );

async function digest(path: string, signal: AbortSignal) {
  const sum = createHash('sha256');
  await pipeline(createReadStream(path), sum, { signal });
  return sum.digest('hex');
}

/** Goes on where the last download was cut off. */
async function download(
  url: string,
  part: string,
  whole: number,
  quit: AbortSignal,
  silence: number,
  report: Report,
) {
  let held = await size(part);
  if (held === whole) return;
  if (held > whole) held = 0;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), silence);
  try {
    const reply = await fetch(url, {
      headers: held ? { range: `bytes=${held}-` } : {},
      signal: AbortSignal.any([stop.signal, quit]),
    });
    if (!reply.ok || !reply.body) throw new Error(`Model: HTTP ${reply.status}`);
    // A server that knows no ranges sends the whole file again.
    if (reply.status !== 206) held = 0;
    const file = createWriteStream(part, { flags: held ? 'a' : 'w' });
    async function* counted(chunks: AsyncIterable<Uint8Array>) {
      for await (const chunk of chunks) {
        timer.refresh();
        held += chunk.length;
        if (held > whole) throw new Error('Model: too long');
        report(held);
        yield chunk;
      }
    }
    await pipeline(reply.body, counted, file);
    if (held < whole) throw new Error('Model: cut off');
  } finally {
    clearTimeout(timer);
  }
}

/** The path of the meaning model on this PC, downloaded once and kept unpacked. After `quit`, the
 *  next call goes on from there. */
export async function meaningModel(
  folder: string,
  address: string,
  file: ModelFile,
  quit: AbortSignal,
  report: Report = () => {},
  silence = 30_000,
) {
  // Only a checked file gets this name, and the name of a model never comes back with other content.
  const path = join(folder, file.name.replace(/\.zst$/, ''));
  if (await size(path)) return path;
  await mkdir(folder, { recursive: true });
  const part = join(folder, file.name + '.part');
  const url = address.replace(/\/*$/, '/') + file.name;
  try {
    for (let again = false; ; again = true) {
      await download(url, part, file.size, quit, silence, report);
      if ((await digest(part, quit)) === file.sha256) break;
      await rm(part);
      if (again) throw damaged;
    }
    const unpacked = path + '.new';
    const target = createWriteStream(unpacked);
    await pipeline(createReadStream(part), createZstdDecompress(), target, { signal: quit });
    await rename(unpacked, path);
    await rm(part);
  } catch (e) {
    throw (e as NodeJS.ErrnoException).code === 'ENOSPC' ? noSpace : e;
  }
  return path;
}
