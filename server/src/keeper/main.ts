import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { admin } from '../shared/contracts.ts';
import { startCore } from '../shared/core.ts';
import { http } from '../shared/http.ts';
import { keeperApi } from './api.ts';

const root = resolve(import.meta.dirname, '../../..');
const home = resolve(
  process.env.KNOWTHINGS_HOME ??
    join(process.env.LOCALAPPDATA ?? homedir(), 'knowthings', 'keeper'),
);
const build = process.env.KNOWTHINGS_BUILD;
process.env.KNOWTHINGS_HOME = home;
if (!build) throw new Error('KNOWTHINGS_BUILD에 관리 프로그램의 작업 폴더를 지정해 주세요.');
process.env.KNOWTHINGS_EXTRACT ??= join(root, 'extract', 'src', 'main.ts');
const executable = join(root, 'core', 'target-gpu', 'release', 'ingest.exe');
let core: ReturnType<typeof startCore> | undefined;
let ready: Promise<unknown> | undefined;
const api = keeperApi(home, (...args) => core!.call(...args));
function start() {
  core = startCore(
    executable,
    () => {
      core = undefined;
      ready = undefined;
    },
    [resolve(build!)],
    'inherit',
  );
  return api.configure();
}
const server = http('admin', join(root, 'web', 'dist', 'keeper'), async (...args) => {
  await (ready ??= start());
  return api.handle(...args);
});
const url = new URL(admin.servers[0].url);
server.listen(Number(url.port), url.hostname, () => {
  api.sync();
  console.log(url.origin);
});
const timer = setInterval(api.sync, 3600000);
function close() {
  clearInterval(timer);
  server.close();
  core?.close();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
