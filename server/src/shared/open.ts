import { execFile, type ExecFileOptions } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import type { Call } from './core.ts';
import { noServer, badInput } from './contracts.ts';
import { validPart, validServer } from './names.ts';

// The plain documents, drawings and pictures of an archive. Every other kind opens by its folder.
const openable =
  /\.(hwpx?|pdf|docx?|xlsx?|pptx|txt|csv|md|rtf|eml|dwg|jpe?g|png|tiff?|gif|bmp|webp|heic|avif)$/i;
export const folderOnly = {
  code: 'bad_input',
  message: '이 종류의 파일은 알것에서 바로 열지 않습니다. 폴더 열기를 눌러 폴더에서 여세요.',
};

/** Runs one PowerShell command without a window and gives what it printed. */
export const powershell = async (command: string, options: ExecFileOptions = {}) =>
  (
    await promisify(execFile)(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { ...options, encoding: 'utf8', windowsHide: true },
    )
  ).stdout.trim();

const driveRoot = (letter: string) =>
  powershell(
    `[Console]::OutputEncoding = [Text.Encoding]::UTF8; (Get-PSDrive -Name ${letter}).DisplayRoot`,
    { timeout: 3000 },
  );

export async function publicationUNC(publication: string | undefined, lookup = driveRoot) {
  if (!publication) throw noServer;
  const drive = /^([a-z]):[\\/]/i.exec(publication);
  if (!drive) return publication;
  const remote = await lookup(drive[1]);
  if (!remote.startsWith('\\\\')) throw noServer;
  return remote.replace(/\\$/, '') + publication.slice(2);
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
    !validServer(server) ||
    !publication.length ||
    !publication.every(validPart)
  )
    throw noServer;
  // Check raw components before Windows can normalize away a traversal or a second host.
  const parts = archivePath.split(/[\\/]/);
  if (parts.length < 2 || !parts.every(validPart) || parts.at(-1) !== fileName) throw badInput;
  if (what === 'folder') parts.pop();
  else if (!openable.test(fileName)) throw folderOnly;
  return '\\\\' + server + '\\' + parts.join('\\');
}

export async function openFile(
  call: Call,
  { doc_id, what }: { doc_id: number; what: 'file' | 'folder' },
  publication: string | undefined,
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
    await powershell(
      "$ErrorActionPreference='Stop'; Invoke-Item -LiteralPath $env:KNOWTHINGS_ORIGINAL",
      { env: { ...process.env, KNOWTHINGS_ORIGINAL: path } },
    );
    return {};
  } catch {
    throw noServer;
  }
}
