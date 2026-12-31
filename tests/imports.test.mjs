// The DLLs of the packed programs (scripts/program/imports.mjs), with small made-up program files.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { addRuntime, checkImports, readImports } from '../scripts/program/imports.mjs';

const root = mkdtempSync(join(tmpdir(), 'knowthings-imports-'));
after(() => rmSync(root, { recursive: true }));

// A 64-bit program file with one section, which holds both import tables and the names.
function program({ dlls = [], delayed = [], linker = [14, 50] }) {
  const data = Buffer.alloc(4096);
  const [pe, header, sections, place, start] = [64, 88, 328, 512, 0x1000];
  data.write('MZ');
  data.writeUInt32LE(pe, 0x3c);
  data.write('PE\0\0', pe);
  data.writeUInt16LE(1, pe + 6);
  data.writeUInt16LE(sections - header, pe + 20);
  data.writeUInt16LE(0x20b, header);
  data.set(linker, header + 2);
  const size = data.length - place;
  [size, start, size, place].forEach((value, i) => data.writeUInt32LE(value, sections + 8 + i * 4));
  let end = 2048;
  function table(index, at, step, field, names) {
    if (names.length) data.writeUInt32LE(at - place + start, header + 112 + index * 8);
    for (const name of names) {
      data.writeUInt32LE(end - place + start, at + field);
      end += data.write(name + '\0', end);
      at += step;
    }
  }
  table(1, 512, 20, 12, dlls);
  table(13, 1024, 32, 4, delayed);
  return data;
}

function folder(name, files) {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name, file)), { recursive: true });
    writeFileSync(join(root, name, file), program(content));
  }
  return join(root, name);
}

test('a program file names its toolset and its DLLs, the delay-loaded ones too', () => {
  const app = folder('read', { 'a.exe': { dlls: ['KERNEL32.dll', 'One.dll'], delayed: ['two.dll'] } });
  assert.deepEqual(readImports(join(app, 'a.exe')),
    { linker: [14, 50], dlls: ['kernel32.dll', 'one.dll', 'two.dll'] });
  writeFileSync(join(app, 'text.dll'), 'no program');
  assert.throws(() => readImports(join(app, 'text.dll')), /Not a program file/);
});

test('a DLL must be beside the program that needs it or belong to Windows', () => {
  const windows = ['KERNEL32.dll', 'api-ms-win-crt-heap-l1-1-0.dll'];
  checkImports(folder('good', { 'a.exe': { dlls: [...windows, 'ONE.dll'] }, 'one.dll': { dlls: windows } }));
  const bad = {
    missing: { 'a.exe': { dlls: ['one.dll'] } },
    delayed: { 'a.exe': { delayed: ['one.dll'] } },
    elsewhere: { 'a.exe': { dlls: ['one.dll'] }, 'b/b.exe': {}, 'b/one.dll': {} },
    'of a DLL': { 'a.exe': { dlls: ['two.dll'] }, 'two.dll': { dlls: ['one.dll'] } },
  };
  for (const [name, files] of Object.entries(bad))
    assert.throws(() => checkImports(folder(name, files)), /needs one\.dll/, name);
  const later = folder('later', { 'a.exe': { dlls: ['api-ms-win-core-made-up-l9-1-0.dll'] } });
  assert.throws(() => checkImports(later), /needs api-ms-win-core-made-up/);
});

test('the DLLs of a DLL are looked for beside the program that loads it', () => {
  const release = 'program/core/target/release/';
  const files = { 'program/kiwi/kiwi.dll': { dlls: ['one.dll'] }, [release + 'search.exe']: {} };
  checkImports(folder('beside search', { ...files, [release + 'one.dll']: {} }));
  const beside = folder('beside kiwi', { ...files, 'program/kiwi/one.dll': {} });
  assert.throws(() => checkImports(beside), /needs one\.dll/);
  assert.throws(() => checkImports(folder('unknown', { 'a.exe': {}, 'b/one.dll': {} })), /No program is known/);
});

test('each program gets what it needs of the newest runtime, and an older one is refused', () => {
  const crt = '/x64/Microsoft.VC1.CRT/';
  // Only the newest one's first file needs the second.
  const runtimes = folder('runtimes', {
    ['14.9.30000' + crt + 'one.dll']: {},
    ['14.50.100' + crt + 'one.dll']: { dlls: ['two.dll'] },
    ['14.50.100' + crt + 'two.dll']: {},
    ['14.50.100' + crt + 'three.dll']: {},
    ['14.50.99' + crt + 'one.dll']: {},
  });
  const found = ['14.9.30000', '14.50.100', '14.50.99'].map(version => join(runtimes, version + crt));
  const files = { 'a.exe': { dlls: ['ONE.dll'] }, 'b/b.exe': { dlls: ['two.dll'] }, 'c/c.exe': { linker: [48, 0] } };
  const app = folder('packed', files);
  addRuntime(app, found);
  checkImports(app);
  const added = ['one.dll', 'two.dll', 'three.dll', 'b/one.dll', 'b/two.dll', 'c/one.dll'];
  assert.deepEqual(added.filter(file => existsSync(join(app, file))), ['one.dll', 'two.dll', 'b/two.dll']);
  assert.throws(() => addRuntime(folder('old', files), found.slice(0, 1)), /newest runtime is 14\.9\.30000/);
  assert.throws(() => addRuntime(app, []), /No Visual C\+\+ runtime/);
});
