import { execFile } from 'node:child_process';
import { access } from 'node:fs/promises';
import { win32 } from 'node:path';
import { promisify } from 'node:util';
import type { Call } from './core.ts';
import { noServer, badInput } from './contracts.ts';

export async function openFile(
  call: Call,
  { doc_id, what }: { doc_id: number; what: 'file' | 'folder' },
) {
  const { folder, file_name } = await call<{ folder: string; file_name: string }>('get_document', {
    doc_id,
    end_byte: 0,
  });
  if (
    !win32.isAbsolute(folder) ||
    /[\\/:]/.test(file_name) ||
    file_name === '.' ||
    file_name === '..'
  )
    throw badInput;
  const path = what === 'folder' ? folder : win32.join(folder, file_name);
  if (
    what === 'file' &&
    /\.(exe|com|bat|cmd|msi|ps1|lnk|url|scr|vbs|js|hta|reg)[. ]*$/i.test(file_name)
  )
    throw badInput;
  try {
    await access(path);
    await promisify(execFile)(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "$ErrorActionPreference='Stop'; Invoke-Item -LiteralPath $env:KNOWTHINGS_ORIGINAL",
      ],
      { windowsHide: true, env: { ...process.env, KNOWTHINGS_ORIGINAL: path } },
    );
    return {};
  } catch {
    throw noServer;
  }
}
