import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isSea } from 'node:sea';
import { promisify } from 'node:util';
import type { Call } from './core.ts';
import { noServer, badInput } from './contracts.ts';
import { read } from './settings.ts';

const powershell = ['-NoProfile', '-NonInteractive', '-Command'];

async function driveRoot(letter: string) {
  const { stdout } = await promisify(execFile)(
    'powershell.exe',
    [
      ...powershell,
      '[Console]::OutputEncoding = [Text.Encoding]::UTF8; (Get-PSDrive -Name ' +
        letter +
        ').DisplayRoot',
    ],
    { windowsHide: true, timeout: 3000 },
  );
  return stdout.trim();
}

export async function publicationUNC(publication?: string, lookup = driveRoot) {
  if (publication === undefined && !isSea()) {
    const home =
      process.env.KNOWTHINGS_HOME ??
      join(process.env.LOCALAPPDATA ?? homedir(), 'knowthings', 'keeper');
    publication = read(join(home, 'settings.json'), { publish_folder: '' }).publish_folder;
  }
  if (!publication) throw noServer;
  const drive = /^([a-z]):[\\/]/i.exec(publication);
  if (!drive) return publication;
  const remote = await lookup(drive[1]);
  if (!remote.startsWith('\\\\')) throw noServer;
  return remote.replace(/\\$/, '') + publication.slice(2);
}

function validPart(part: string) {
  return part && !/[\x00-\x1f\\/:*?"<>|]|[. ]$/.test(part);
}

export function originalPath(
  publicationUNC: string,
  archivePath: string,
  fileName: string,
  what: 'file' | 'folder',
) {
  const unc = publicationUNC.replaceAll('/', '\\');
  const [server, ...publication] = unc.slice(2).replace(/\\$/, '').split('\\');
  if (
    !unc.startsWith('\\\\') ||
    !/^[\p{L}\p{N}_.-]+$/u.test(server) ||
    !validPart(server) ||
    !publication.length ||
    !publication.every(validPart)
  )
    throw noServer;
  // Check raw components before Windows can normalize away a traversal or a second host.
  const parts = archivePath.split(/[\\/]/);
  if (parts.length < 2 || !parts.every(validPart) || parts.at(-1) !== fileName) throw badInput;
  if (what === 'folder') parts.pop();
  else if (/\.(exe|com|bat|cmd|msi|ps1|lnk|url|scr|vbs|js|hta|reg)$/i.test(fileName))
    throw badInput;
  return '\\\\' + server + '\\' + parts.join('\\');
}

export async function openFile(
  call: Call,
  { doc_id, what }: { doc_id: number; what: 'file' | 'folder' },
  publication?: string,
) {
  // An older database's display folder can include a stale host. Only path is share-relative.
  const document = await call<{ path: string; file_name: string }>('get_document', {
    doc_id,
    end_byte: 0,
  });
  const unc = await publicationUNC(publication).catch(() => {
    throw noServer;
  });
  const path = originalPath(unc, document.path, document.file_name, what);
  try {
    if ((await stat(path)).isDirectory() !== (what === 'folder')) throw noServer;
    await promisify(execFile)(
      'powershell.exe',
      [
        ...powershell,
        "$ErrorActionPreference='Stop'; Invoke-Item -LiteralPath $env:KNOWTHINGS_ORIGINAL",
      ],
      { windowsHide: true, env: { ...process.env, KNOWTHINGS_ORIGINAL: path } },
    );
    return {};
  } catch {
    throw noServer;
  }
}
