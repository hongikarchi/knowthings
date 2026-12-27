import { badInput, notFound } from '../shared/contracts.ts';
import type { Call, Progress } from '../shared/core.ts';
import { questionId, type Question, type questionLog } from '../shared/log.ts';
import type { diagnostics } from './diagnostics.ts';
import { history } from './questions.ts';

type Answer = Question & {
  read_up_to: string;
  ai_program: string | null;
  can_widen: boolean;
  found: unknown[];
};
type Log = ReturnType<typeof questionLog>;
export const running = { code: 'request_running', message: '이미 진행 중인 요청이 있습니다.' };

// One question, from its request to its entry in the log.
export function answers(call: Call, report: ReturnType<typeof diagnostics>) {
  const pending = new Map<string, () => Promise<unknown>>();
  // The one conversation the AI program still remembers, with its asker and log.
  // A question of any other conversation brings its history from the log.
  let live: { id: string; person: string; log: Log } | undefined;
  function forget() {
    live = undefined;
  }
  async function ask(person: string, log: Log, input: any, progress: Progress) {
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
      const remembered =
        live?.id === conversation_id && live?.person === person && live?.log === log;
      const entries =
        conversation_id !== undefined && (!remembered || widen !== undefined)
          ? history(await log.list(), person, conversation_id)
          : undefined;
      if (stopped) throw { code: 'stopped', message: '답 쓰기를 멈췄습니다.' };
      if (widen !== undefined) {
        const original = entries?.find((e) => e.question_id === widen);
        if (original?.status !== 'not_in_passages' || original.question !== question)
          throw badInput;
      }
      let standalone: string | undefined;
      forget();
      pending.set(request_id, () => call('stop', { target_id: question_id }));
      const answer = await call<Answer>(
        'create_answer',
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
      await log.append(person, {
        ...record,
        kind: 'question',
        question,
        standalone,
        widen_of: widen,
      });
      if (answer.ai_program) live = { id: answer.conversation_id, person, log };
      timing.finish(answer);
      return answer;
    } catch (e) {
      timing.finish(undefined, e);
      throw e;
    } finally {
      pending.delete(request_id);
    }
  }
  async function stop(request_id: string) {
    const cancel = pending.get(request_id);
    if (!cancel) throw notFound;
    return cancel();
  }
  return { ask, stop, forget, busy: () => pending.size > 0 };
}
