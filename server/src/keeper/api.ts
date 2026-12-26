import { isAbsolute, join } from 'node:path';
import { badInput } from '../shared/contracts.ts';
import type { Call } from '../shared/core.ts';
import type { Handler } from '../shared/http.ts';
import { openFile } from '../shared/open.ts';
import { read, save } from '../shared/settings.ts';
import { reviews } from './reviews.ts';
import { updates } from './updates.ts';

export function keeperApi(home: string, call: Call) {
  const file = join(home, 'settings.json');
  let settings = read(file, { archive_folders: [], publish_folder: '', spreadsheet: '' });
  let log = reviews(home, settings.publish_folder, call);
  const update = updates(home, call, () =>
    JSON.stringify([settings.publish_folder, ...settings.archive_folders]),
  );
  const sync = () => void log.sync().catch(() => {});
  const configure = () => call('configure', settings);
  const handle: Handler = async (op, input, progress) => {
    switch (op) {
      case 'get_settings':
        return settings;
      case 'update_settings':
        if (
          !isAbsolute(input.publish_folder) ||
          !input.archive_folders.length ||
          !input.archive_folders.every((path: string) => isAbsolute(path))
        )
          throw badInput;
        save(file, input);
        if (settings.publish_folder !== input.publish_folder) {
          log = reviews(home, input.publish_folder, call);
          sync();
        }
        settings = input;
        await configure();
        return input;
      case 'open_file':
        return openFile(call, input, settings.publish_folder);
      case 'list_bad_answers':
      case 'list_candidates':
      case 'update_bad_answer':
        return log.handle(op, input, progress);
      case 'get_update':
        return update.current();
      case 'stop_update':
        return update.stop();
      case 'update_database':
        if (!settings.archive_folders.length || !settings.publish_folder) throw badInput;
        return update.start(input.dry_run);
      default:
        return call(op, input);
    }
  };
  return { handle, configure, sync };
}
