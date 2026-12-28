// The reader's server as a sample: the contract's operations over the made-up archive, at the pace of the real run.
import { dayOf } from '../words';
import type {
  Answer,
  ConversationSummary,
  CopyProgress,
  QuestionEntry,
  ReaderApi,
  ReaderSettings,
  Sentence,
} from '../reader-types';
import { answerTo, log as firstLog, ME } from './answers';
import {
  BUILT_AT,
  countsOf,
  documentOf,
  fail,
  filePage,
  filesOf,
  getDocument,
  projects,
  READ_UP_TO,
  searchResult,
  VERSION,
  wait,
} from './archive';
import { scenario, type Scenario } from './scenario';

const log: QuestionEntry[] = [...firstLog];
let settings: ReaderSettings = { database_folder: '\\\\견본서버\\알것', person: ME };
let asked = 0;
let copying: CopyProgress | null = null;
const pending = new Map<string, AbortController>();
const mine = () => log.filter((e) => e.person === settings.person);

/** The log is newest first, so the earliest question of each conversation supplies its title last. */
function pastConversations(entries: QuestionEntry[]): ConversationSummary[] {
  const byId = new Map<string, ConversationSummary>();
  for (const { conversation_id, question, asked_at } of entries) {
    const current = byId.get(conversation_id);
    if (current) {
      current.title = question;
      current.count++;
    } else
      byId.set(conversation_id, { conversation_id, title: question, last: asked_at, count: 1 });
  }
  return [...byId.values()];
}

/** The wait for an answer that never comes, shorter than the real 30 seconds so that the state is soon seen. */
const LATE_MS = 6000;

const needData = () => {
  if (scenario.get() === 'no_data')
    fail('no_database', '이 PC에 알것 자료가 아직 없습니다. 먼저 받아야 물어볼 수 있습니다.');
};
const needServer = () => {
  if (['server_down', 'arriving_offline'].includes(scenario.get()))
    fail('no_server', '회사 서버에 연결할 수 없습니다.');
};

/** What each state makes of a question whose documents were found; every other state answers it. */
const outcome: Partial<Record<Scenario, Answer['status']>> = {
  not_in_archive: 'not_in_passages',
  late: 'ai_late',
  cut: 'ai_late',
  signed_out: 'ai_failed',
};

export const sampleReader: ReaderApi = {
  async search_documents({ question }) {
    needData();
    await wait(1000);
    return searchResult(answerTo(question, false).found);
  },

  async get_document(input) {
    needData();
    return getDocument(input);
  },

  async list_projects({ text = '' }) {
    needData();
    await wait(200);
    const plain = (s: string) => s.replace(/\s/g, '').toLowerCase();
    return {
      projects: projects
        .filter((p) => [p.name, ...p.aliases].some((n) => plain(n).includes(plain(text))))
        .sort((a, b) => (b.start_month ?? '').localeCompare(a.start_month ?? ''))
        .map(({ cards, ...facts }) => facts),
    };
  },

  async get_project({ project_id }) {
    needData();
    await wait(200);
    const p =
      projects.find((x) => x.project_id === project_id) ??
      fail('not_found', '프로젝트를 찾을 수 없습니다.');
    return { ...p, files: countsOf(filesOf(project_id)) };
  },

  async list_conversations() {
    return { conversations: pastConversations(mine()) };
  },

  async get_conversation({ conversation_id }) {
    const entries = mine()
      .filter((e) => e.conversation_id === conversation_id)
      .reverse();
    if (!entries.length) fail('not_found', '대화를 찾을 수 없습니다.');
    return { entries };
  },

  async list_questions({ from, to, person, rating, text, question_id }) {
    await wait(200);
    return {
      entries: log.filter(
        (e) =>
          (!question_id || question_id === e.question_id) &&
          (!text ||
            [e.question, ...e.sentences.map((s) => s.text)].some((t) =>
              t.toLowerCase().includes(text.toLowerCase()),
            )) &&
          (!from || dayOf(e.asked_at) >= from) &&
          (!to || dayOf(e.asked_at) <= to) &&
          (!person || e.person === person) &&
          (!rating || (e.rating ?? 'none') === rating),
      ),
      next_cursor: null,
    };
  },

  async get_database() {
    const first = scenario.get() === 'no_data';
    const later = scenario.get() === 'copying';
    const arriving = ['arriving', 'arriving_offline', 'model_late'].includes(scenario.get());
    const full = scenario.get() === 'no_space';
    return {
      database_version: first ? null : VERSION,
      built_at: first ? null : BUILT_AT,
      read_up_to: first ? null : READ_UP_TO,
      copying: copying || arriving ? VERSION : later ? 'sample-2026-12-16' : null,
      progress:
        copying ??
        (later || arriving
          ? { what: 'documents', percent: arriving ? 42 : 50, minutes_left: 3 }
          : null),
      ...((arriving || full) && { partial: true }),
      ...(full && {
        problem: {
          code: 'no_space',
          message: '자료를 받으려면 이 PC에 빈 공간이 1.2GB 더 필요합니다.',
        },
      }),
    };
  },

  async create_answer(input, onProgress, onDraft) {
    needData();
    if (scenario.get() === 'arriving_offline') needServer();
    const state = scenario.get();
    if (pending.has(input.request_id)) fail('request_running', '이미 답을 쓰고 있습니다.');
    if (input.conversation_id && !mine().some((e) => e.conversation_id === input.conversation_id))
      fail('not_found', '대화를 찾을 수 없습니다.');
    const controller = new AbortController();
    const { signal } = controller;
    pending.set(input.request_id, controller);
    const pause = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        signal.throwIfAborted();
        const timer = setTimeout(resolve, ms);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(signal.reason);
          },
          { once: true },
        );
      });
    try {
      const followUp = input.conversation_id !== undefined && !input.widen;
      const a = answerTo(input.question, followUp);
      if (state === 'arriving' || state === 'model_late') {
        onProgress?.({ step: 'wait', for: state === 'arriving' ? 'data' : 'model' });
        await pause(state === 'arriving' ? 1500 : 4000);
      }
      if (followUp) {
        onProgress?.({ step: 'understand' });
        await pause(900);
      }
      onProgress?.({ step: 'search', ...(a.rewritten ? { standalone: a.rewritten } : {}) });
      await pause(1000);
      const found = state === 'nothing' ? [] : searchResult(a.found).documents;
      const status = found.length ? (outcome[state] ?? 'answered') : 'no_match';
      const whole = status === 'answered' ? [...a.sentences] : [];
      if (state === 'cut') whole.push(...a.sentences.slice(0, 1));
      const last = whole.at(-1);
      if (state === 'unchecked' && last)
        whole[whole.length - 1] = {
          ...last,
          checked: false,
          citations: last.citations.map((c) => ({ ...c, quote: null })),
        };
      const sentences: Sentence[] = [];
      let sources: Answer['sources'] = [];
      const send = (sentence: Sentence) => {
        sentences.push(sentence);
        const named = sentences.flatMap((s) => s.citations.map((c) => c.source));
        sources = a.sources.filter((s) => named.includes(s.number));
        onProgress?.({ step: 'write', sentence, sources });
      };
      if (found.length) {
        onProgress?.({
          step: 'write',
          documents: found,
          database_version: VERSION,
          ...(state === 'model_late' && { words_only: true as const }),
        });
        await pause(status === 'ai_failed' ? 400 : 1500);
        if (state === 'at_once') await pause(2500);
        else
          while (whole[0]?.checked) {
            await pause(1000);
            send(whole.shift()!);
          }
        if (status === 'ai_late') await pause(LATE_MS);
      }
      if (status === 'answered') {
        onProgress?.({ step: 'check' });
        await pause(500);
        whole.forEach(send);
      }
      asked += 1;
      const question_id = `sample-new-${asked}`;
      const conversation_id = input.conversation_id ?? question_id;
      const answer: Answer = {
        question_id,
        conversation_id,
        database_version: VERSION,
        read_up_to: READ_UP_TO,
        status,
        ai_program: status === 'answered' || status === 'not_in_passages' ? 'claude' : null,
        sentences,
        sources,
        found:
          status === 'ai_late' || status === 'ai_failed' || status === 'not_in_passages'
            ? found.map(({ rank, passages, copies, ...ref }) => ref)
            : [],
        can_widen: status === 'not_in_passages' && !input.widen,
      };
      if (state === 'model_late') {
        onDraft?.(answer);
        await pause(LATE_MS);
      }
      log.unshift({
        question_id,
        conversation_id,
        asked_at: new Date().toISOString(),
        database_version: VERSION,
        ...(a.rewritten ? { standalone: a.rewritten } : {}),
        person: settings.person,
        question: input.question,
        status,
        sentences,
        sources,
        rating: null,
        resolution: null,
      });
      return answer;
    } finally {
      pending.delete(input.request_id);
    }
  },

  async prepare_answer() {
    return {};
  },

  async stop_answer({ request_id }) {
    const controller = pending.get(request_id) ?? fail('not_found', '진행 중인 답이 없습니다.');
    controller.abort({ code: 'stopped', message: '답 쓰기를 멈췄습니다.' });
    return {};
  },

  async update_answer({ question_id, rating }) {
    await wait(150);
    const i = log.findIndex((e) => e.question_id === question_id);
    const e = log[i] ?? fail('not_found', '질문을 찾을 수 없습니다.');
    if (e.person !== settings.person) fail('not_the_asker', '질문한 사람만 평가할 수 있습니다.');
    if (e.rating) fail('already_rated', '이미 평가한 답입니다.');
    return (log[i] = { ...e, rating });
  },

  async list_project_files({ project_id, ...page }) {
    needData();
    await wait(200);
    return filePage(project_id, page);
  },

  async get_settings() {
    return settings;
  },

  async update_settings(input) {
    await wait(300);
    return (settings = input);
  },

  async get_connection() {
    await wait(100);
    return {
      ai_program: scenario.get() === 'signed_out' ? null : 'claude',
      file_server: !['server_down', 'arriving_offline'].includes(scenario.get()),
    };
  },

  async copy_database(onProgress) {
    needServer();
    // Only the first part: the rest goes on arriving behind the question screen.
    for (const percent of [0, 1]) {
      copying = { what: 'documents', percent, minutes_left: 30 };
      onProgress(copying);
      await wait(900);
    }
    copying = null;
    scenario.set('arriving');
    return sampleReader.get_database();
  },

  async open_file({ doc_id }) {
    needServer();
    documentOf(doc_id);
    return {};
  },
};
