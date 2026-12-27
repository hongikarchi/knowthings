import { isAbsolute, join } from 'node:path';
import { badInput } from '../shared/contracts.ts';
import type { Call } from '../shared/core.ts';
import type { Handler } from '../shared/http.ts';
import { openFile } from '../shared/open.ts';
import { read, save } from '../shared/settings.ts';
import { archive } from './archive.ts';
import { reviews } from './reviews.ts';
import { updates } from './updates.ts';

/** `call` asks the program that updates, `search` the one that reads what is published. */
export function keeperApi(home: string, models: string, call: Call, search: Call) {
  const file = join(home, 'settings.json');
  let settings = read(file, { archive_folders: [], publish_folder: '', spreadsheet: '' });
  const data = archive(home, models, search);
  let log = reviews(home, settings.publish_folder, data);
  const update = updates(
    home,
    call,
    () => JSON.stringify([settings.publish_folder, ...settings.archive_folders]),
    () => data.follow(settings.publish_folder),
  );
  const sync = () => void log.sync().catch(() => {});
  const configure = () => call('configure', settings);
  const open = () => data.open(settings.publish_folder);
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
          log = reviews(home, input.publish_folder, data);
          sync();
          data.follow(input.publish_folder);
        }
        settings = input;
        await configure();
        return input;
      case 'open_file':
        return openFile(data.call, input, settings.publish_folder);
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
      case 'get_archive':
        return data.count();
      default:
        return data.call(op, input);
    }
  };
  return { handle, configure, open, sync };
}
