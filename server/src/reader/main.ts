import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { reader } from '../shared/contracts.ts';
import { startCore } from '../shared/core.ts';
import { http } from '../shared/http.ts';
import { readerApi } from './api.ts';
import { configure, listen } from './installed.ts';

const root = configure();
const home = resolve(
  process.env.KNOWTHINGS_HOME ??
    join(process.env.LOCALAPPDATA ?? homedir(), 'knowthings', 'reader'),
);
const executable = join(root, 'core', 'target', 'release', 'search.exe');
let core: ReturnType<typeof startCore> | undefined;
let ready: Promise<unknown> | undefined;
const api = readerApi(home, (...args) => core!.call(...args));
function start() {
  core = startCore(executable, () => {
    core = undefined;
    ready = undefined;
  });
  return api.restore();
}
const server = http(
  'reader',
  join(root, 'web', 'dist', 'reader'),
  // What needs the data waits for it in the core.
  (...args) => {
    ready ??= start();
    return api.handle(...args);
  },
  api.diagnostics,
);
const url = new URL(reader.servers[0].url);
listen(
  () =>
    server.listen(Number(url.port), url.hostname, async () => {
      ready ??= start();
      console.log(url.origin);
      api.startDiagnostics();
      await ready;
      api.refresh();
    }),
  close,
  api.prepareQuit,
);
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
