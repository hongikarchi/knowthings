import { join } from 'node:path';
import { badInput, noServer, notFound } from '../shared/contracts.ts';
import { questionId, questionLog, type Question } from '../shared/log.ts';
import { openFile } from '../shared/open.ts';
import { read, save } from '../shared/settings.ts';
import type { Call, Progress } from '../shared/core.ts';
import type { Handler } from '../shared/http.ts';
import { database } from './database.ts';
import { diagnostics } from './diagnostics.ts';
import { program } from './connection.ts';
import { publication } from './publication.ts';
import { validFolders } from './folders.ts';
import { conversations, history, page } from './questions.ts';

type Answer = Question & {
  read_up_to: string;
  ai_program: string | null;
  can_widen: boolean;
  found: unknown[];
};
const running = { code: 'request_running', message: '이미 진행 중인 요청이 있습니다.' };

export function readerApi(home: string, call: Call) {
  const file = join(home, 'settings.json');
  let settings = read(file, {
    person: '',
    database_folder: process.env.KNOWTHINGS_DATABASE_FOLDER ?? '',
  });
  let locate = publication(home, settings.database_folder);
  let log = questionLog(home, settings.database_folder, locate);
  const report = diagnostics(home, () => locate());
  const db = database(home, call, report);
  let live: string | undefined;
  const pending = new Map<string, () => Promise<unknown>>();
  let quitting = false;
  // Check and close both entry points in one turn, before the shell gets the reply.
  function prepareQuit() {
    if (pending.size || db.busy()) return false;
    quitting = true;
    return true;
  }
  let retry: NodeJS.Timeout | undefined;
  let wait = 60000;
  // Only a lost connection is tried again before the hourly refresh.
  function copy(progress?: Progress) {
    return db.update(locate, progress).then(
      (state) => {
        clearTimeout(retry);
        wait = 60000;
        return state;
      },
      (e) => {
        clearTimeout(retry);
        if (e === noServer)
          retry = setTimeout(() => {
            wait = Math.min(wait * 2, 3600000);
            refresh();
          }, wait).unref();
        throw e;
      },
    );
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
    const mine = async () => (await current.list()).filter((e) => e.person === person);
    switch (op) {
      case 'get_settings':
        return settings;
      case 'update_settings': {
        if (!validFolders(input.database_folder) || !input.person.trim()) throw badInput;
        const changed = input.database_folder !== database_folder;
        if (changed && db.busy()) throw running;
        save(file, input);
        live = undefined;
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
        return db.state();
      case 'copy_database':
        return copy(progress);
      case 'open_file':
        return openFile(call, input, await locate());
      case 'list_questions':
        return page(await current.list(), input);
      case 'list_conversations':
        return conversations(await mine());
      case 'get_conversation':
        live = undefined;
        return { entries: history(await mine(), input.conversation_id) };
      case 'update_answer':
        return current.rate(person, input.question_id, input.rating);
      case 'stop_answer': {
        const stop = pending.get(input.request_id);
        if (!stop) throw notFound;
        return stop();
      }
      case 'create_answer': {
        if (!person || !database_folder) throw badInput;
        const { request_id, conversation_id, widen, question } = input;
        if (pending.has(request_id)) throw running;
        const question_id = questionId();
        const timing = report.question(question_id);
        let stopped = false;
        pending.set(request_id, async () => {
          stopped = true;
          return {};
        });
        try {
          const entries =
            conversation_id !== undefined && (conversation_id !== live || widen !== undefined)
              ? history(await mine(), conversation_id)
              : undefined;
          if (stopped) throw { code: 'stopped', message: '답 쓰기를 멈췄습니다.' };
          if (widen !== undefined) {
            const original = entries?.find((e) => e.question_id === widen);
            if (original?.status !== 'not_in_passages' || original.question !== question)
              throw badInput;
          }
          let standalone: string | undefined;
          live = undefined;
          pending.set(request_id, () => call('stop', { target_id: question_id }));
          const answer = await call<Answer>(
            op,
            { request: input, question_id, history: entries },
            (p) => {
              if (p.attempted) return timing.attempt(p.attempted);
              timing.step(p.step);
              if (typeof p.standalone === 'string') standalone = p.standalone;
              progress(p);
            },
            question_id,
          );
          const { can_widen, found, ...record } = answer;
          timing.step('log');
          await current.append(person, {
            ...record,
            kind: 'question',
            question,
            standalone,
            widen_of: widen,
          });
          if (settings.person === person && current === log && answer.ai_program)
            live = answer.conversation_id;
          timing.finish(answer);
          return answer;
        } catch (e) {
          timing.finish(undefined, e);
          throw e;
        } finally {
          pending.delete(request_id);
        }
      }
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
      live = undefined;
      return db.restore();
    },
  };
}
