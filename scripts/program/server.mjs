import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
const require = createRequire(resolve('server/package.json'));
const { build } = require('esbuild');

export async function packServer(program, version, folder, model) {
  const work = '.scratch/sea';
  fs.mkdirSync(work, { recursive: true });
  const main = work + '/server.cjs';
  const result = await build({
    entryPoints: ['server/src/reader/main.ts'],
    target: 'node24', bundle: true, platform: 'node', format: 'cjs',
    logOverride: { 'empty-import-meta': 'silent' }, // source paths only used outside SEA
    outfile: main, metafile: true,
  });
  if (Object.keys(result.metafile.inputs).some(f => /\/src\/keeper\//.test(f)))
    throw Error('Keeper code in reader');

  const assets = {};
  for (const name of ['reader.openapi', 'question-log.schema', 'parts.schema', 'diagnostics.schema', 'codex'])
    assets[name + '.json'] = 'contracts/' + name + '.json';
  function asset(name, data, replacer) {
    assets[name] = work + '/' + name;
    fs.writeFileSync(assets[name], JSON.stringify(data, replacer));
  }
  const core = require('../contracts/core.schema.json');
  for (const key of ['Request', 'Reply']) {
    delete core.$defs['Keeper' + key];
    core.$defs[key].oneOf = core.$defs[key].oneOf.filter(r => !r.$ref.includes('Keeper'));
  }
  // Shared operation descriptions also discuss keeper-only commands.
  asset('core.schema.json', core, (key, value) => key === 'description' ? undefined : value);
  asset('reader.json', { version, folder, model });

  const output = work + '/server.blob';
  const config = work + '/sea.json';
  fs.writeFileSync(config, JSON.stringify({ main, output, assets, disableExperimentalSEAWarning: true }));
  const run = (exe, ...args) => execFileSync(exe, args, { stdio: 'inherit' });
  run(process.execPath, '--experimental-sea-config', config);
  const target = join(program, 'server.exe');
  fs.copyFileSync(process.execPath, target);
  const kits = join(process.env['ProgramFiles(x86)'], 'Windows Kits/10/bin');
  const tool = fs.readdirSync(kits).sort().reverse()
    .map(v => join(kits, v, 'x64/signtool.exe')).find(f => fs.existsSync(f));
  run(tool, 'remove', '/s', target);
  run(process.execPath, 'server/node_modules/postject/dist/cli.js', target, 'NODE_SEA_BLOB', output,
    '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2');
}
