import { createHash, hash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, stat, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';

const block = 65536;
const batch = 2 ** 21;
type Block = [string, string, number, number];
type Manifest = { sha256: string; size: number; blocks: Block[] };

function valid(m: Manifest, sha: string, size: number) {
  return (
    m?.sha256 === sha &&
    m.size === size &&
    Array.isArray(m.blocks) &&
    m.blocks.length === Math.ceil(size / block) &&
    m.blocks.every(
      (b) =>
        Array.isArray(b) &&
        b.length === 4 &&
        typeof b[0] === 'string' &&
        /^[a-f0-9]{64}$/.test(b[0]) &&
        typeof b[1] === 'string' &&
        /^[0-9]{1,40}$/.test(b[1]) &&
        Number.isSafeInteger(b[2]) &&
        b[2] >= 0 &&
        Number.isSafeInteger(b[3]) &&
        b[3] > 0 &&
        b[3] <= block * 2 &&
        Number.isSafeInteger(b[2] + b[3]),
    )
  );
}

async function range(f: FileHandle, start: number, size: number) {
  const data = Buffer.allocUnsafe(size);
  for (let n = 0; n < size;) {
    const { bytesRead } = await f.read(data, n, size - n, start + n);
    if (!bytesRead) throw new Error('Short block');
    n += bytesRead;
  }
  return data;
}

export async function digest(path: string) {
  const sum = createHash('sha256');
  for await (const chunk of createReadStream(path, { highWaterMark: batch })) sum.update(chunk);
  return sum.digest('hex');
}

type Put = (key: string, data: Buffer) => Promise<void>;
type Received = (bytes: number, remaining: number) => void;

async function reuse(previous: string, missing: Map<string, number[]>, put: Put) {
  const old = await open(previous, 'r');
  try {
    const length = (await old.stat()).size;
    for (let i = 0; i < length && missing.size; i += batch) {
      const data = await range(old, i, Math.min(batch, length - i));
      for (let j = 0; j < data.length; j += block) {
        const bytes = data.subarray(j, j + block);
        const key = hash('sha256', bytes);
        if (missing.has(key)) await put(key, bytes);
      }
    }
  } finally {
    await old.close();
  }
}

async function fetchMissing(
  folder: string,
  m: Manifest,
  missing: Map<string, number[]>,
  put: Put,
  received: Received,
) {
  const packs = new Map<string, Block[]>();
  let left = 0;
  for (const positions of missing.values()) {
    const b = m.blocks[positions[0] / block];
    const list = packs.get(b[1]) ?? [];
    list.push(b);
    packs.set(b[1], list);
    left += b[3];
  }
  received(0, left);
  for (const [id, list] of packs) {
    list.sort((a, b) => a[2] - b[2]);
    const pack = await open(join(folder, `pack-${id}.zst`), 'r');
    try {
      // Merge adjacent frames into one share read, even for scattered destination offsets.
      for (let i = 0; i < list.length;) {
        const start = list[i][2];
        let length = list[i][3];
        let end = i + 1;
        while (
          end < list.length &&
          list[end][2] === start + length &&
          length + list[end][3] <= batch
        )
          length += list[end++][3];
        const data = await range(pack, start, length);
        left -= length;
        received(length, left);
        while (i < end) {
          const [key, , offset, n] = list[i++];
          const bytes = zstdDecompressSync(data.subarray(offset - start, offset - start + n), {
            maxOutputLength: block,
          });
          if (hash('sha256', bytes) !== key) return false;
          await put(key, bytes);
        }
      }
    } finally {
      await pack.close();
    }
  }

  return true;
}

// A failed check requests a whole copy. A network interruption leaves the part for the next attempt.
export async function rebuild(
  folder: string,
  source: string,
  sha: string,
  size: number,
  part: string,
  previous: string | undefined,
  received: Received,
) {
  try {
    const path = source + '.blocks.json';
    const info = await stat(path).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (!info) return 'legacy';
    if (info.size > 512 + Math.ceil(size / block) * 160) return 'fallback';
    const raw = await readFile(path);
    received(raw.length, size);
    const m: Manifest = JSON.parse(raw.toString());
    if (!valid(m, sha, size)) return 'fallback';
    const missing = new Map<string, number[]>();
    const out = await open(part, 'r+').catch((e) => {
      if (e.code !== 'ENOENT') throw e;
      return open(part, 'wx+');
    });
    try {
      const present = Math.min(size, (await out.stat()).size);
      for (let i = 0; i < size; i += batch) {
        const data =
          i < present ? await range(out, i, Math.min(batch, present - i)) : Buffer.alloc(0);
        for (let j = i; j < Math.min(i + batch, size); j += block) {
          const key = m.blocks[j / block][0];
          const bytes = data.subarray(j - i, j - i + block);
          if (bytes.length && hash('sha256', bytes) === key) continue;
          const positions = missing.get(key) ?? [];
          positions.push(j);
          missing.set(key, positions);
        }
      }
      async function put(key: string, bytes: Buffer) {
        for (const pos of missing.get(key)!) {
          if (bytes.length !== Math.min(block, size - pos)) throw new Error('Wrong block length');
          await out.write(bytes, 0, bytes.length, pos);
        }
        missing.delete(key);
      }
      if (previous && missing.size) await reuse(previous, missing, put);
      if (!(await fetchMissing(folder, m, missing, put, received))) return 'fallback';
      await out.truncate(size);
    } finally {
      await out.close();
    }
    return (await digest(part)) === sha ? 'verified' : 'fallback';
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (
      code &&
      !['ENOENT', 'ENOTDIR', 'EACCES', 'EISDIR', 'ERR_BUFFER_TOO_LARGE'].includes(code) &&
      !code.startsWith('ZSTD_')
    )
      throw e;
    return 'fallback';
  }
}
