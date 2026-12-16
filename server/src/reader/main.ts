import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { reader } from '../shared/contracts.ts';
import { startCore } from '../shared/core.ts';
import { http } from '../shared/http.ts';
import { readerApi } from './api.ts';

const root = resolve(import.meta.dirname, '../../..');
const home = resolve(
  process.env.KNOWTHINGS_HOME ??
    join(process.env.LOCALAPPDATA ?? homedir(), 'knowthings', 'reader'),
);
const executable = join(root, 'core', 'target', 'release', 'search.exe');
let core: ReturnType<typeof startCore> | undefined;
let ready: Promise<void> | undefined;
const api = readerApi(home, (...args) => core!.call(...args));
function start() {
  core = startCore(executable, () => {
    core = undefined;
    ready = undefined;
  });
  return api.restore();
}
const server = http('reader', join(root, 'web', 'dist', 'reader'), async (...args) => {
  await (ready ??= start());
  return api.handle(...args);
});
const url = new URL(reader.servers[0].url);
server.listen(Number(url.port), url.hostname, async () => {
  await (ready ??= start());
  api.refresh();
  console.log(url.origin);
});
const timer = setInterval(async () => {
  await (ready ??= start());
  api.refresh();
}, 3600000);
function close() {
  clearInterval(timer);
  server.close();
  core?.close();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
