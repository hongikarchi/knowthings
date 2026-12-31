import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const root = resolve(import.meta.dirname, '../..');
const read = (file) => readFileSync(resolve(root, file), 'utf8');

function licence(folder) {
  const files = readdirSync(folder).filter((name) => /^(licen[cs]e|notice|copyright)\b/i.test(name));
  if (!files.some((name) => /^licen/i.test(name))) throw new Error('Missing licence in ' + folder);
  return files.map((name) => read(join(folder, name))).join('\n');
}

// A momentary fault is tried again, for about a minute in all.
async function github(path) {
  let fault;
  for (const seconds of [0, 2, 5, 10, 20]) {
    await setTimeout(seconds * 1000);
    try {
      const response = await fetch('https://raw.githubusercontent.com/' + path,
        { signal: AbortSignal.timeout(5000) });
      if (response.ok) return await response.text();
      fault = response.status;
      if (fault !== 429 && fault < 500) break;
    } catch (error) {
      fault = error.cause?.code ?? error.message;
    }
  }
  throw new Error(`Missing licence: ${path} (${fault})`);
}

// Only normal dependencies reachable from search, never the entire workspace.
function searchLicences(notices) {
  const { packages, resolve } = JSON.parse(
    execFileSync('cargo', ['metadata', '--locked', '--format-version', '1',
      '--filter-platform', 'x86_64-pc-windows-msvc'], { cwd: join(root, 'core'), maxBuffer: 1e7 }),
  );
  const included = new Set([packages.find((pkg) => pkg.name === 'search').id]);
  for (const id of included) {
    for (const dep of resolve.nodes.find((node) => node.id === id).deps) {
      if (dep.dep_kinds.some(({ kind }) => kind === null)) included.add(dep.pkg);
    }
  }
  for (const pkg of packages) {
    if (!pkg.source || !included.has(pkg.id)) continue;
    const dir = dirname(pkg.manifest_path);
    notices[`${pkg.name} ${pkg.version} (${pkg.license})`] = licence(dir);
    if (pkg.name === 'onig_sys') notices.Oniguruma = read(join(dir, 'oniguruma/COPYING'));
  }
}

export async function writeNotices(folder) {
  const notices = {};
  for (const part of ['server', 'web']) {
    const { packages } = JSON.parse(read(`${part}/package-lock.json`));
    for (const [path, pkg] of Object.entries(packages)) {
      if (path && !pkg.dev)
        notices[`${path.split('node_modules/').at(-1)} ${pkg.version}`] = licence(join(root, part, path));
    }
  }
  for (const font of readdirSync(join(root, 'web/public/fonts'), { withFileTypes: true }))
    if (font.isDirectory()) notices[font.name] = read(`web/public/fonts/${font.name}/LICENSE`);
  for (const file of readdirSync(join(root, 'web/src/lib/ui/LICENSES')))
    notices[file] = read(`web/src/lib/ui/LICENSES/${file}`);

  const { libraries, packageFolders } = JSON.parse(read('.scratch/windows/obj/project.assets.json'));
  for (const [name, { path }] of Object.entries(libraries)) {
    if (name.startsWith('Microsoft.NETFramework.ReferenceAssemblies')) continue;
    notices[name] = name.startsWith('Velopack/')
      ? await github(`velopack/${path}/LICENSE`)
      : licence(join(Object.keys(packageFolders)[0], path));
  }
  searchLicences(notices);
  const rust = execFileSync('rustc', ['--version'], { encoding: 'utf8' }).split(' ')[1];
  const sources = {
    [`Rust ${rust}`]: `rust-lang/rust/${rust}/LICENSE-MIT`,
    [`Node.js ${process.version}`]: `nodejs/node/${process.version}/LICENSE`,
    'ONNX Runtime 1.31.0': 'microsoft/onnxruntime/v1.31.0/LICENSE',
    'ONNX Runtime notices': 'microsoft/onnxruntime/v1.31.0/ThirdPartyNotices.txt',
    'BAAI/bge-m3 tokenizer': 'FlagOpen/FlagEmbedding/897baa67c0ffddbfccf4e6776ff55310d67809d4/LICENSE',
    'Kiwi 0.26.0 and model (Apache-2.0)': 'bab2min/Kiwi/v0.26.0/LICENSE',
    'Kiwi notices': 'bab2min/Kiwi/v0.26.0/NOTICE',
    // Libraries linked into kiwi.dll, pinned to the Kiwi release's submodules.
    'Eigen (source: https://gitlab.com/libeigen/eigen/-/tree/3.4.0)': 'spdx/license-list-data/v3.26.0/text/MPL-2.0.txt',
    cpuinfo: 'pytorch/cpuinfo/05dd959fa26c7e68fa229495a35f55e06a3b9655/LICENSE',
    mimalloc: 'microsoft/mimalloc/fbd8b99c2b828428947d70fdc046bb55609be93e/LICENSE',
    'JSON for Modern C++': 'nlohmann/json/55f93686c01528224f448c19128836e7df245f72/LICENSE.MIT',
  };
  const texts = await Promise.all(Object.values(sources).map(github));
  Object.keys(sources).forEach((name, i) => (notices[name] = texts[i]));
  // Their terms ask for this protection, not for a copyright notice (ADR-017).
  notices['Microsoft Visual C++ Runtime'] = `
msvcp140.dll, msvcp140_1.dll, vcruntime140.dll and vcruntime140_1.dll are unchanged files of Microsoft
Visual Studio, copyright Microsoft Corporation (https://aka.ms/vs/18/redistribution). They may be used and
passed on only as part of this program, and may not be changed, reverse engineered or taken out of it.`;
  const sections = Object.entries(notices).map(([name, text]) => `===== ${name} =====\n\n${text.trim()}\n`);
  writeFileSync(join(folder, 'THIRD-PARTY-NOTICES.txt'), sections.join('\n'));
}
