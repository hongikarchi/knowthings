import { join } from 'node:path';
import { badInput } from '../shared/contracts.ts';
import { questionLog } from '../shared/log.ts';
import { openFile } from '../shared/open.ts';
import { read, save } from '../shared/settings.ts';
import type { Call, Progress } from '../shared/core.ts';
import type { Handler } from '../shared/http.ts';
import { answers, running } from './answers.ts';
import { database } from './database.ts';
import { diagnostics } from './diagnostics.ts';
import { program } from './connection.ts';
import { publication } from './publication.ts';
import { validFolders } from './folders.ts';
import { conversations, history, page } from './questions.ts';

export function readerApi(home: string, call: Call) {
  const file = join(home, 'settings.json');
  let settings = read(file, {
    person: '',
    database_folder: process.env.KNOWTHINGS_DATABASE_FOLDER ?? '',
  });
  let locate = publication(home, settings.database_folder);
  let log = questionLog(home, settings.database_folder, locate);
  const report = diagnostics(home, () => locate());
  const db = database(home, call, process.env.KNOWTHINGS_MODEL_ADDRESS ?? '', report);
  const answering = answers(call, report, () => !!db.state().partial);
  let quitting = false;
  // Check and close both entry points in one turn, before the shell gets the reply.
  function prepareQuit() {
    if (answering.busy()) return false;
    quitting = true;
    db.quit();
    return true;
  }
  let retry: NodeJS.Timeout | undefined;
  let wait = 60000;
  // Only a lost connection is tried again before the hourly refresh.
  function copy(progress?: Progress) {
    const { arrived, done } = db.update(locate, progress);
    done.then(
      () => {
        clearTimeout(retry);
        wait = 60000;
      },
      (e) => {
        clearTimeout(retry);
        if (e.code === 'no_server')
          retry = setTimeout(() => {
            wait = Math.min(wait * 2, 3600000);
            refresh();
          }, wait).unref();
      },
    );
    return arrived;
  }
  function refresh() {
    if (quitting) return;
    void report.sync();
    if (!settings.person || !settings.database_folder) return;
    void copy().catch(() => {});
    void log.sync().catch(report.error);
  }
  const handle: Handler = async (op, input, progress) => {
    if (quitting) throw running;
    const { person, database_folder } = settings;
    const current = log;
    switch (op) {
      case 'get_settings':
        return settings;
      case 'update_settings': {
        if (!validFolders(input.database_folder) || !input.person.trim()) throw badInput;
        const changed = input.database_folder !== database_folder;
        if (changed && db.busy()) throw running;
        save(file, input);
        answering.forget();
        settings = input;
        if (changed) {
          locate = publication(home, input.database_folder);
          void report.sync();
          log = questionLog(home, input.database_folder, locate);
          if (db.state().database_version) refresh();
        }
        return settings;
      }
      case 'get_connection': {
        const [ai_program, folder] = await Promise.all([program(), locate()]);
        const file_server = !!folder;
        if (file_server) {
          void report.sync();
          void current.sync().catch(report.error);
        }
        return { ai_program, file_server };
      }
      case 'get_database':
        await db.known();
        return db.state();
      case 'copy_database':
        return copy(progress);
      case 'open_file':
        return openFile(call, input, await locate());
      case 'list_questions':
        return page(await current.list(), input);
      case 'list_conversations':
        return conversations(await current.list(), person);
      case 'get_conversation':
        answering.forget();
        return { entries: history(await current.list(), person, input.conversation_id) };
      case 'update_answer':
        return current.rate(person, input.question_id, input.rating);
      case 'stop_answer':
        return answering.stop(input.request_id);
      case 'create_answer':
        if (!person || !database_folder) throw badInput;
        return answering.ask(person, current, input, progress);
      default:
        return call(op, input);
    }
  };
  return {
    handle: report.monitor(handle),
    prepareQuit,
    diagnostics: report.export,
    syncDiagnostics: report.sync,
    startDiagnostics: report.start,
    refresh,
    restore: () => {
      answering.forget();
      return db.restore();
    },
  };
}
