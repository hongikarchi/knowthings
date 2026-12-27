import { appendFileSync, mkdirSync, readdirSync } from 'node:fs';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { noServer, published } from './contracts.ts';

export const pc = hostname();
export function day(at: string) {
  const date = new Date(at);
  return new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

type Valid = (row: unknown) => boolean;
export async function rows<T>(path: string, valid: Valid) {
  let data: string;
  try {
    data = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const result: T[] = [];
  for (const line of data.split('\n')) {
    if (!line) continue;
    try {
      const row = JSON.parse(line);
      if (valid(row)) result.push(row);
    } catch {
      /* A concurrent writer can leave a partial last line. */
    }
  }
  return result;
}

// One file of JSON lines per PC and local day. This PC's own files stay in `local` and are sent
// on to the subfolder `name` of the publication folder. Replay only missing lines on reconnect,
// including after an exit between the local and remote appends.
export function daily(
  local: string,
  name: string,
  valid: Valid,
  locate: () => string | Promise<string>,
) {
  const files = () =>
    readdirSync(local)
      .filter((file) => file.endsWith('_' + pc + '.jsonl'))
      .sort();
  const lines = async (path: string) => (await rows(path, valid)).map((r) => JSON.stringify(r));
  const waiting = new Set<string>();
  try {
    for (const file of files()) waiting.add(file);
  } catch {
    // No local history yet.
  }
  let delivery = Promise.resolve();
  function sync() {
    delivery = delivery.then(async () => {
      if (!waiting.size) return;
      const source = await locate();
      if (!source) return;
      const remote = join(source, name);
      for (const file of waiting) {
        waiting.delete(file);
        try {
          if (!(await published(source))) throw noServer;
          await mkdir(remote, { recursive: true });
          const known = new Set(await lines(join(remote, file)));
          const missing = (await lines(join(local, file))).filter((line) => !known.has(line));
          if (missing.length) await appendFile(join(remote, file), missing.join('\n') + '\n');
        } catch {
          waiting.add(file);
          break;
        }
      }
    });
    return delivery;
  }
  // The line is on this PC when the call returns. The promise follows its delivery.
  function append(row: { at: string }) {
    const file = day(row.at) + '_' + pc + '.jsonl';
    mkdirSync(local, { recursive: true });
    appendFileSync(join(local, file), JSON.stringify(row) + '\n');
    waiting.add(file);
    return sync();
  }
  return { files, append, sync };
}
