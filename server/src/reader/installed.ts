import { dirname, resolve } from 'node:path';
import { getAsset, isSea } from 'node:sea';
import { reader } from '../shared/contracts.ts';

export function configure() {
  if (!isSea()) return resolve(import.meta.dirname, '../../..');
  const root = dirname(process.execPath);
  const defaults = JSON.parse(getAsset('reader.json', 'utf8'));
  process.env.KNOWTHINGS_BUILD = root;
  process.env.KNOWTHINGS_VERSION = defaults.version;
  process.env.KNOWTHINGS_DATABASE_FOLDER = defaults.folder;
  const port = process.env.KNOWTHINGS_TEST_PORT;
  if (port) reader.servers[0].url = 'http://127.0.0.1:' + Number(port);
  return root;
}

// The window signals once the server belongs to its Windows job.
export function listen(start: () => void, close: () => void) {
  if (!isSea()) return start();
  process.stdin.once('data', start).once('end', close);
}
