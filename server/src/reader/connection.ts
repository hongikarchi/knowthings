import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { reachable } from './database.ts';

export function connected(folder: string) {
  return Promise.race([reachable(folder), setTimeout(1500, false, { ref: false })]);
}

function signedIn(command: string, args: string[]) {
  return new Promise<boolean>((resolve) =>
    execFile(command, args, { windowsHide: true, timeout: 5000 }, (error) => resolve(!error)),
  );
}

export async function program() {
  if (await signedIn('claude', ['auth', 'status'])) return 'claude';
  const path = join(
    process.env.APPDATA ?? '',
    'npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe',
  );
  return (await signedIn(existsSync(path) ? path : 'codex', ['login', 'status'])) ? 'codex' : null;
}
