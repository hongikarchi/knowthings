import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { writeNotices } from './notices.mjs';
import { addRuntime } from './imports.mjs';
import { checkReader } from './check-reader.mjs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a numeric version');
// The build of the server checks it.
const folder = (process.env.KNOWTHINGS_DATABASE_FOLDER || '').trim();
// Where the readers download the meaning model. A trial may use a server on this PC.
const modelAddress = (process.env.KNOWTHINGS_MODEL_ADDRESS || '').trim();
if (!/^https:\/\/|^http:\/\/127\.0\.0\.1[:/]/.test(modelAddress))
  throw Error('Expected the web address of the meaning model in KNOWTHINGS_MODEL_ADDRESS');

const shell = 'desktop/windows';
const out = resolve('.scratch/reader', version);
const app = join(out, 'app');
const program = join(app, 'program');
const run = (exe, args, cwd = '.') => execFileSync(exe, args, { cwd, stdio: 'inherit' });
const copy = (src, dest) => fs.cpSync(src, join(program, dest), { recursive: true });

// Use public, hash-checked inputs even on a machine with a local archive.
function download(url, sha256) {
  const file = '.scratch/' + url.split('/').pop();
  if (!fs.existsSync(file)) run('curl.exe', ['-fsSL', '--retry', '3', url, '-o', file]);
  if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== sha256)
    throw Error('Unexpected digest: ' + file);
  return file;
}

fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(program, { recursive: true });
const kiwi = 'https://github.com/bab2min/Kiwi/releases/download/v0.26.0/';
const dll = download(kiwi + 'kiwi_win_x64_v0.26.0.zip',
  '095654128146be7a997c199af3bbcc3bb879702aab34d07107d5552b5f496e13');
const model = download(kiwi + 'kiwi_model_v0.26.0_base.tgz',
  '544210d3570ab29d7de1bc9b0f386a7bc1858c795a7ae0db7b0000671aabe198');
fs.mkdirSync(join(program, 'kiwi/model'), { recursive: true });
run('tar', ['-xf', dll, '-C', join(program, 'kiwi'), '--strip-components', '1', 'lib/kiwi.dll']);
run('tar', ['-xf', model, '-C', join(program, 'kiwi/model'), '--strip-components', '3']);
copy(download('https://huggingface.co/BAAI/bge-m3/resolve/main/tokenizer.json',
  '21106b6d7dab2952c1d496fb21d5dc9db75c28ed361a05f5020bbba27810dd08'), 'model/tokenizer.json');

process.env.CARGO_PROFILE_RELEASE_DEBUG = '0';
// Joined with the flags of server/.cargo, which Cargo finds only from that folder.
process.env.CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS = '--remap-path-prefix=' + process.env.USERPROFILE + '=/build --remap-path-prefix=' + process.cwd() + '=/src';
const build = (part, ...what) => run('cargo', ['build', '--locked', '--release', ...what], part);
process.env.KNOWTHINGS_READER = JSON.stringify({ version, folder, model: modelAddress });
build('server', '--bin', 'server');
copy('server/target/release/server.exe', 'server.exe');
build('core', '-p', 'search');
// ort-sys links ONNX Runtime statically and copies its DirectML dependency.
for (const file of ['search.exe', 'DirectML.dll']) {
  const path = 'core/target/release/' + file;
  copy(path, path);
}
run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'reader', '--logLevel', 'warn'], 'web');
for (const file of ['index.html', 'assets', 'images/brand/mark-ink.png', 'images/brand/mark-white.png']) {
  const path = 'web/dist/reader/' + file;
  copy(path, path);
}
process.env.KNOWTHINGS_VERSION = version;
build(shell);
fs.copyFileSync(shell + '/target/release/KnowThings.exe', join(app, 'KnowThings.exe'));
await writeNotices(app);

addRuntime(app);
checkReader(app);
run('dotnet', ['tool', 'restore'], shell);
run('dotnet', ['vpk', 'pack', '--packId', 'KnowThings.Reader', '--packVersion', version,
  '--packDir', app, '--mainExe', 'KnowThings.exe', '--runtime', 'win-x64',
  '--packTitle', '알것', '--packAuthors', 'hongikarchi', '--icon', 'assets/app.ico',
  '--outputDir', join(out, 'installer')], shell);
