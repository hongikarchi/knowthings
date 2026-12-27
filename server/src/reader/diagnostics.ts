import { execFile } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, statfsSync } from 'node:fs';
import { access, appendFile, mkdir, readFile } from 'node:fs/promises';
import { cpus, hostname, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { pointerFile, reader, schema } from '../shared/contracts.ts';
import type { Handler } from '../shared/http.ts';
import { day } from '../shared/log.ts';
import { programs } from './connection.ts';

const valid = schema('diagnostics.schema.json');
const pc = hostname();
const knownCodes = new Set([
  ...reader.components.schemas.Error.properties.code.enum,
  'ai_late',
  'ai_failed',
  'ENOENT',
  'EACCES',
  'EPERM',
  'ENOSPC',
  'EBUSY',
  'EIO',
]);

// An exception message (including its first stack line) may contain a document.
function frames(error: unknown) {
  const stack = error instanceof Error ? error.stack : new Error().stack;
  return (stack ?? '').split('\n').flatMap((line) => {
    const m =
      /^\s+at .*?((?:api|answers|database|diagnostics|core|http|log)\.ts|server\.exe)?:(\d+):(\d+)\)?$/.exec(
        line,
      );
    return m ? [(m[1] ?? 'runtime') + ':' + m[2] + ':' + m[3]] : [];
  });
}

function graphics() {
  return new Promise<string[]>((resolve) =>
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-CimInstance Win32_VideoController).Name',
      ],
      { windowsHide: true, timeout: 10000 },
      (error, out) => resolve(error ? [] : out.trim().split(/\r?\n/).filter(Boolean)),
    ),
  );
}

async function lines(path: string) {
  const data = await readFile(path, 'utf8').catch((e) => {
    if (e.code === 'ENOENT') return '';
    throw e;
  });
  return data.split('\n').filter((line) => {
    try {
      return line && valid(JSON.parse(line));
    } catch {
      return false; // interrupted last write
    }
  });
}

export function diagnostics(home: string, folder: () => string | Promise<string>) {
  const local = join(home, 'diagnostics');
  const files = () =>
    readdirSync(local)
      .filter((name) => name.endsWith('_' + pc + '.jsonl'))
      .sort();
  const waiting = new Set<string>();
  try {
    for (const file of files()) waiting.add(file);
  } catch {
    // No local history yet.
  }
  let delivery = Promise.resolve();
  function sync() {
    if (!waiting.size) return delivery;
    delivery = delivery.then(async () => {
      if (!waiting.size) return;
      const source = await folder();
      if (!source) return;
      const remote = join(source, 'diagnostics');
      for (const file of waiting) {
        waiting.delete(file);
        try {
          await access(join(source, pointerFile));
          await mkdir(remote, { recursive: true });
          const path = join(remote, file);
          const known = new Set(await lines(path));
          const missing = (await lines(join(local, file))).filter((row) => !known.has(row));
          if (missing.length) await appendFile(path, missing.join('\n') + '\n');
        } catch {
          waiting.add(file);
          break;
        }
      }
    });
    return delivery;
  }
  function write(event: object) {
    const at = new Date().toISOString();
    const row = { at, pc, version: process.env.KNOWTHINGS_VERSION ?? 'dev', event };
    if (!valid(row)) return;
    const file = day(at) + '_' + pc + '.jsonl';
    try {
      mkdirSync(local, { recursive: true });
      appendFileSync(join(local, file), JSON.stringify(row) + '\n');
      waiting.add(file);
      void sync();
    } catch {
      // A full disk must not make an otherwise usable reader fail.
    }
  }
  function error(e: unknown, question_id?: string) {
    const code = (e as NodeJS.ErrnoException)?.code;
    write({
      kind: 'error',
      code: knownCodes.has(code) ? code : 'unknown',
      stack: frames(e),
      question_id,
    });
  }
  function question(question_id: string) {
    const seconds: Record<string, number> = {};
    let current = 'prepare';
    let attempted: string | null = null;
    let since = performance.now();
    function step(next: unknown) {
      const now = performance.now();
      seconds[current] = (seconds[current] ?? 0) + (now - since) / 1000;
      since = now;
      if (
        next === 'understand' ||
        next === 'search' ||
        next === 'write' ||
        next === 'check' ||
        next === 'log'
      )
        current = next;
    }
    return {
      step,
      attempt(program: unknown) {
        if (program === 'claude' || program === 'codex') attempted = program;
      },
      finish(answer?: { status: string; ai_program: string | null }, failure?: unknown) {
        step(null);
        const status = answer?.status;
        const outcome =
          status === 'ai_late' ? 'timeout' : !answer || status === 'ai_failed' ? 'error' : 'answer';
        const ai_program = answer?.ai_program ?? attempted;
        write({ kind: 'question', question_id, seconds, ai_program, outcome });
        if (outcome !== 'answer') error(failure ?? { code: status }, question_id);
      },
    };
  }
  return {
    sync,
    error,
    question,
    monitor(handle: Handler): Handler {
      return async (op, input, progress) => {
        try {
          return await handle(op, input, progress);
        } catch (e) {
          if (op !== 'create_answer' && op !== 'copy_database') error(e);
          throw e;
        }
      };
    },
    copy(first: boolean, what: string, bytes: number, seconds: number) {
      write({ kind: 'copy', first, what, bytes, seconds });
    },
    async start() {
      try {
        mkdirSync(local, { recursive: true });
        const disk = statfsSync(local);
        write({
          kind: 'start',
          windows: release(),
          cpu: cpus()[0]?.model ?? '',
          memory_bytes: totalmem(),
          free_bytes: disk.bavail * disk.bsize,
        });
        const [gpu, status] = await Promise.all([graphics(), programs()]);
        write({ kind: 'programs', gpu, ...status });
      } catch (e) {
        error(e);
      }
    },
    async export() {
      const rows = await Promise.all(files().map((file) => lines(join(local, file))));
      return rows.flat().join('\n') + '\n';
    },
  };
}
