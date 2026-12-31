import fs from 'node:fs';
import { join } from 'node:path';
import { checkImports } from './imports.mjs';

const allowed = [
  /^KnowThings\.exe(?:\.config)?$/,
  /^(?:Microsoft\.Web\.WebView2\.(?:Core|WinForms|Wpf)|Newtonsoft\.Json|Velopack|(?:runtimes\/win-x64\/native\/)?WebView2Loader)\.dll$/,
  /^THIRD-PARTY-NOTICES\.txt$/,
  /^program\/(?:server\.exe|core\/target\/release\/(?:search\.exe|DirectML\.dll))$/,
  /^program\/(?:core\/target\/release\/)?(?:msvcp140|msvcp140_1|vcruntime140|vcruntime140_1)\.dll$/,
  /^program\/(?:kiwi\/(?:kiwi\.dll|model\/\w+\.(?:mdl|dict|txt|morph))|model\/tokenizer\.json)$/,
  /^program\/web\/dist\/reader\/(?:index\.html|assets\/[\w.-]+\.(?:css|js|woff2)|images\/brand\/[\w.-]+\.(?:svg|png))$/,
];

export function checkReader(app) {
  for (const file of fs.readdirSync(app, { recursive: true })) {
    const path = join(app, file);
    if (fs.statSync(path).isDirectory()) continue;
    const name = file.replaceAll('\\', '/');
    if (!allowed.some(rule => rule.test(name)) || /keeper|ingest|extract-dwg/i.test(name))
      throw Error('Unexpected packed file: ' + name);
    const data = fs.readFileSync(path);
    // The core links SQLite. Only a database starts with this header.
    if (data.subarray(0, 16).toString() === 'SQLite format 3\0') throw Error('Packed database');
    for (const text of ['C:\\Users\\', 'C:/Users/', 'C:\\\\Users\\\\', '/Users/',
      'KeeperRequest', 'get_archive', 'update_database', 'src/keeper/', 'src\\keeper\\', 'NODE_SEA']) {
      if (data.includes(text) || data.includes(Buffer.from(text, 'utf16le')))
        throw Error('Forbidden marker in ' + name + ': ' + text);
    }
  }
  checkImports(app);
}
