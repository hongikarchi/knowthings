import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { published } from '../shared/contracts.ts';
import { read, save } from '../shared/settings.ts';
import { addresses } from './folders.ts';

// Share one in-flight probe between copies, log delivery and connection checks.
// A Windows network read may outlive our timeout. Do not queue another behind it.
export function publication(home: string, value: string, probe = published) {
  const folders = [...new Set(addresses(value).filter(Boolean))];
  const file = join(home, 'address.json');
  let preferred = read(file, '');
  const pending = new Set<string>();
  let checking: Promise<string> | undefined;

  async function find() {
    const order = folders.includes(preferred)
      ? [preferred, ...folders.filter((f) => f !== preferred)]
      : folders;
    for (const folder of order) {
      if (pending.has(folder)) continue;
      pending.add(folder);
      const result = probe(folder).finally(() => pending.delete(folder));
      const ok = await Promise.race([result, setTimeout(750, false, { ref: false })]);
      if (!ok) continue;
      if (preferred !== folder) {
        preferred = folder;
        try {
          save(file, folder);
        } catch {
          // A read-only profile can still remember the address for this session.
        }
      }
      return folder;
    }
    return '';
  }
  return () =>
    (checking ??= find().finally(() => {
      checking = undefined;
    }));
}
