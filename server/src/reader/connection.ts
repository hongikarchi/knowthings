import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { reachable } from './database.ts';

export function connected(folder: string) {
  return Promise.race([reachable(folder), setTimeout(1500, false, { ref: false })]);
}

function probe(command: string, args: string[]) {
  return new Promise<'missing' | 'signed_in' | 'signed_out' | 'unknown'>((resolve) =>
    execFile(command, args, { windowsHide: true, timeout: 5000 }, (error) =>
      resolve(
        !error
          ? 'signed_in'
          : error.code === 'ENOENT'
            ? 'missing'
            : error.killed
              ? 'unknown'
              : 'signed_out',
      ),
    ),
  );
}

export async function programs() {
  const path = join(
    process.env.APPDATA ?? '',
    'npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe',
  );
  const [claude, codex] = await Promise.all([
    probe('claude', ['auth', 'status']),
    probe(existsSync(path) ? path : 'codex', ['login', 'status']),
  ]);
  return { claude, codex };
}

export async function program() {
  const { claude, codex } = await programs();
  return claude === 'signed_in' ? 'claude' : codex === 'signed_in' ? 'codex' : null;
}
