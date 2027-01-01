// The DLLs that the packed programs name: the Visual C++ runtime is put beside them, and every other
// one must be packed too or belong to Windows (ADR-017).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { posix, join } from 'node:path';

// Part of every Windows 11. Being in System32 of some PC proves nothing, because other programs put
// files there. Add a name only after seeing it in a new Windows, such as Windows Sandbox.
const windows = new Set([
  ...`advapi32 bcryptprimitives combase comctl32 crypt32 d3d12 dbghelp dwmapi dxgi gdi32 imm32 iphlpapi
    kernel32 msimg32 ntdll ole32 oleaut32 secur32 setupapi shell32 shlwapi user32 userenv winhttp winmm
    ws2_32`.split(/\s+/),
  ...`appmodel-runtime-l1-1-0 core-console-l1-1-0 core-datetime-l1-1-0 core-debug-l1-1-0
    core-errorhandling-l1-1-0 core-fibers-l1-1-0 core-file-l1-1-0 core-handle-l1-1-0 core-heap-l1-1-0
    core-interlocked-l1-1-0 core-libraryloader-l1-2-0 core-libraryloader-l1-2-1
    core-localization-l1-2-0 core-memory-l1-1-0 core-path-l1-1-0 core-processenvironment-l1-1-0
    core-processthreads-l1-1-0 core-processthreads-l1-1-1 core-profile-l1-1-0 core-rtlsupport-l1-1-0
    core-string-l1-1-0 core-synch-l1-1-0 core-synch-l1-2-0 core-sysinfo-l1-1-0 core-timezone-l1-1-0
    core-util-l1-1-0 crt-convert-l1-1-0 crt-environment-l1-1-0 crt-filesystem-l1-1-0 crt-heap-l1-1-0
    crt-locale-l1-1-0 crt-math-l1-1-0 crt-runtime-l1-1-0 crt-stdio-l1-1-0 crt-string-l1-1-0
    crt-time-l1-1-0 crt-utility-l1-1-0 eventing-provider-l1-1-0`.split(/\s+/)
    .map(name => 'api-ms-win-' + name),
].map(name => name + '.dll'));

// Windows looks for the DLLs of a DLL in the folder of the running program, not in the DLL's own.
const loadedFrom = {
  'program/kiwi': 'program/core/target/release',
};

const programs = app => fs.readdirSync(app, { recursive: true })
  .map(file => file.replaceAll('\\', '/')).filter(file => /\.(?:exe|dll)$/i.test(file));
const isExe = file => /\.exe$/i.test(file);

// The toolset that linked a program file, and the DLLs it names, the delay-loaded ones too.
export function readImports(path) {
  const data = fs.readFileSync(path);
  const pe = data.toString('latin1', 0, 2) === 'MZ' ? data.readUInt32LE(0x3c) : 0;
  if (!pe || data.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw Error('Not a program file: ' + path);
  const header = pe + 24;
  const tables = header + (data.readUInt16LE(header) === 0x20b ? 112 : 96);
  const sections = header + data.readUInt16LE(pe + 20);
  function offset(address) {
    for (let i = 0; i < data.readUInt16LE(pe + 6); i++) {
      const [start, size, place] = [12, 16, 20].map(at => data.readUInt32LE(sections + i * 40 + at));
      if (address >= start && address < start + size) return address - start + place;
    }
    throw Error('Damaged program file: ' + path);
  }
  function names(table, size, field) {
    const found = [];
    const address = data.readUInt32LE(tables + table * 8);
    for (let at = address && offset(address); at && data.readUInt32LE(at + field); at += size) {
      const start = offset(data.readUInt32LE(at + field));
      found.push(data.toString('latin1', start, data.indexOf(0, start)).toLowerCase());
    }
    return found;
  }
  return { linker: [data[header + 2], data[header + 3]], dlls: [...names(1, 20, 12), ...names(13, 32, 4)] };
}

// Preview versions of Visual Studio stay out: their runtime may not be passed on.
function installedRuntimes() {
  const vswhere = join(process.env['ProgramFiles(x86)'], 'Microsoft Visual Studio/Installer/vswhere.exe');
  return execFileSync(vswhere, ['-products', '*', '-utf8',
    '-find', 'VC\\Redist\\MSVC\\*\\x64\\Microsoft.VC*.CRT'], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
}

// Puts the files of the newest Visual C++ runtime that a program needs into the program's folder.
export function addRuntime(app, folders = installedRuntimes()) {
  const [runtime] = folders
    .map(folder => ({ folder, version: /[\\/](\d+)\.(\d+)\.(\d+)[\\/]x64[\\/]/.exec(folder).slice(1).map(Number) }))
    .sort(({ version: a }, { version: b }) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
  if (!runtime) throw Error('No Visual C++ runtime found: Visual Studio needs its C++ build tools');
  const [major, minor] = runtime.version;
  for (const exe of programs(app).filter(isExe)) {
    const { linker, dlls } = readImports(join(app, exe));
    const needed = new Set(dlls);
    for (const dll of needed) {
      const file = join(runtime.folder, dll);
      if (!fs.existsSync(file)) continue;
      // Microsoft supports only a runtime that is as new as the toolset, or newer.
      if (major !== linker[0] || minor < linker[1])
        throw Error(`${exe} was linked by ${linker.join('.')}, but the newest runtime is ${runtime.version.join('.')}`);
      fs.copyFileSync(file, join(app, posix.dirname(exe), dll));
      for (const next of readImports(file).dlls) needed.add(next);
    }
  }
}

export function checkImports(app) {
  const files = programs(app);
  const packed = new Set(files.map(file => file.toLowerCase()));
  for (const file of files) {
    const own = posix.dirname(file);
    const folder = isExe(file) ? own : loadedFrom[own] ?? own;
    if (!files.some(exe => isExe(exe) && posix.dirname(exe) === folder))
      throw Error('No program is known to load ' + file);
    for (const dll of readImports(join(app, file)).dlls)
      if (!windows.has(dll) && !packed.has(posix.join(folder, dll).toLowerCase()))
        throw Error(`${file} needs ${dll}, which is neither in its program's folder nor part of Windows`);
  }
}
