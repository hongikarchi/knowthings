import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { admin } from '../shared/contracts.ts';
import { type Call, startCore } from '../shared/core.ts';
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
const programs = join(root, 'core', 'target-gpu', 'release');

/** A program of the core. It starts with the first request, and again after it has ended. */
function program(name: string, args: string[], begin: () => Promise<unknown>) {
  let core: ReturnType<typeof startCore> | undefined;
  let ready: Promise<unknown> | undefined;
  const call: Call = (...message) => core!.call(...message);
  function start() {
    const ended = () => {
      core = undefined;
      ready = undefined;
    };
    core = startCore(join(programs, name), ended, args, 'inherit');
    return begin();
  }
  return { call, ready: () => (ready ??= start()), close: () => core?.close() };
}
const ingest = program('ingest.exe', [resolve(build)], () => api.configure());
const search = program('search.exe', [], () => api.open());
const api = keeperApi(home, join(build, 'model'), ingest.call, search.call);
const server = http('admin', join(root, 'web', 'dist', 'keeper'), async (...args) => {
  await Promise.all([ingest.ready(), search.ready()]);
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
  ingest.close();
  search.close();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
