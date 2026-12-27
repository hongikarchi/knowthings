import { execFile } from 'node:child_process';
import { mkdirSync, statfsSync } from 'node:fs';
import { cpus, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { reader, schema } from '../shared/contracts.ts';
import { daily, pc, rows } from '../shared/daily.ts';
import type { Handler } from '../shared/http.ts';
import { programs } from './connection.ts';

const valid = schema('diagnostics.schema.json');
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
      /^\s+at .*?((?:api|answers|database|diagnostics|model|core|daily|http|log)\.ts|server\.exe)?:(\d+):(\d+)\)?$/.exec(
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

export function diagnostics(home: string, folder: () => string | Promise<string>) {
  const local = join(home, 'diagnostics');
  const { files, append, sync } = daily(local, 'diagnostics', valid, folder);
  function write(event: object) {
    const at = new Date().toISOString();
    const row = { at, pc, version: process.env.KNOWTHINGS_VERSION ?? 'dev', event };
    if (!valid(row)) return;
    try {
      void append(row);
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
  function question(question_id: string, partial = () => false) {
    const seconds: Record<string, number> = {};
    let current = 'prepare';
    let attempted: string | null = null;
    let from_server: true | undefined;
    let since = performance.now();
    function step(next: unknown) {
      const now = performance.now();
      seconds[current] = (seconds[current] ?? 0) + (now - since) / 1000;
      since = now;
      if (next === 'search' && partial()) from_server = true;
      if (
        next === 'wait' ||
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
      finish(
        answer?: { status: string; ai_program: string | null },
        failure?: unknown,
        words_only?: true,
      ) {
        step(null);
        const status = answer?.status ?? (failure as { code?: string } | undefined)?.code;
        const outcome =
          status === 'ai_late' ? 'timeout' : !answer || status === 'ai_failed' ? 'error' : 'answer';
        const ai_program = answer?.ai_program ?? attempted;
        const how = { from_server, words_only };
        write({ kind: 'question', question_id, seconds, ai_program, outcome, ...how });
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
      const all = await Promise.all(files().map((file) => rows(join(local, file), valid)));
      return (
        all
          .flat()
          .map((row) => JSON.stringify(row))
          .join('\n') + '\n'
      );
    },
  };
}
