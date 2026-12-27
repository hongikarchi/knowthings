import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { getAsset, isSea } from 'node:sea';
import { reader } from '../shared/contracts.ts';

export function configure() {
  if (!isSea()) return resolve(import.meta.dirname, '../../..');
  const root = dirname(process.execPath);
  const defaults = JSON.parse(getAsset('reader.json', 'utf8'));
  process.env.KNOWTHINGS_BUILD = root;
  process.env.KNOWTHINGS_VERSION = defaults.version;
  process.env.KNOWTHINGS_DATABASE_FOLDER = defaults.folder;
  process.env.KNOWTHINGS_MODEL_ADDRESS = defaults.model;
  const port = process.env.KNOWTHINGS_TEST_PORT;
  if (port) reader.servers[0].url = 'http://127.0.0.1:' + Number(port);
  return root;
}

// The first line confirms job membership. Later lines request a safe exit.
export function listen(start: () => void, close: () => void, prepareQuit: () => boolean) {
  if (!isSea()) return start();
  const shell = createInterface({ input: process.stdin, crlfDelay: Infinity });
  shell.once('close', close).once('line', () => {
    start();
    shell.on('line', () => console.log(prepareQuit() ? 'ok' : 'busy'));
  });
}
