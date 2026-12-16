// The reader's server as a sample: the contract's operations over the made-up archive, at the pace of the real run.
import { dayOf } from '../words';
import type { Answer, QuestionEntry, ReaderApi, ReaderSettings } from '../reader-types';
import { answerTo, log as firstLog, ME } from './answers';
import {
  BUILT_AT,
  countsOf,
  documentOf,
  fail,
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

/** The wait for an answer that never comes, shorter than the real 30 seconds so that the state is soon seen. */
const LATE_MS = 6000;

const needData = () => {
  if (scenario.get() === 'no_data')
    fail('no_database', '이 PC에 알것 자료가 아직 없습니다. 먼저 받아야 물어볼 수 있습니다.');
};
const needServer = () => {
  if (scenario.get() === 'server_down') fail('no_server', '회사 서버에 연결할 수 없습니다.');
};

/** What each state makes of a question whose documents were found; every other state answers it. */
const outcome: Partial<Record<Scenario, Answer['status']>> = {
  not_in_archive: 'not_in_passages',
  late: 'ai_late',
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

  async list_questions({ from, to, person, rating }) {
    await wait(200);
    return {
      entries: log.filter(
        (e) =>
          (!from || dayOf(e.asked_at) >= from) &&
          (!to || dayOf(e.asked_at) <= to) &&
          (!person || e.person === person) &&
          (!rating || (e.rating ?? 'none') === rating),
      ),
      next_cursor: null,
    };
  },

  async get_database() {
    if (scenario.get() === 'no_data')
      return { database_version: null, built_at: null, read_up_to: null, copying: null };
    return {
      database_version: VERSION,
      built_at: BUILT_AT,
      read_up_to: READ_UP_TO,
      copying: scenario.get() === 'copying' ? 'sample-2026-12-16' : null,
    };
  },

  async create_answer(input, onProgress) {
    needData();
    const state = scenario.get();
    const followUp = input.conversation_id !== undefined && !input.widen;
    const a = answerTo(input.question, followUp);
    if (followUp) {
      onProgress?.({ step: 'understand' });
      await wait(900);
    }
    onProgress?.({ step: 'search', ...(a.rewritten ? { standalone: a.rewritten } : {}) });
    await wait(1000);
    const found = state === 'nothing' ? [] : searchResult(a.found).documents;
    const status = found.length ? (outcome[state] ?? 'answered') : 'no_match';
    if (found.length) {
      onProgress?.({ step: 'write', documents: found });
      await wait(status === 'ai_failed' ? 400 : status === 'ai_late' ? LATE_MS : 3500);
    }
    if (status === 'answered') {
      onProgress?.({ step: 'check' });
      await wait(500);
    }
    const sentences = status === 'answered' ? [...a.sentences] : [];
    const last = sentences.at(-1);
    if (state === 'unchecked' && last)
      sentences[sentences.length - 1] = {
        ...last,
        checked: false,
        citations: last.citations.map((c) => ({ ...c, quote: null })),
      };
    const sources = status === 'answered' ? a.sources : [];
    asked += 1;
    const question_id = `sample-new-${asked}`;
    const conversation_id = input.conversation_id ?? question_id;
    log.unshift({
      question_id,
      conversation_id,
      asked_at: new Date().toISOString(),
      person: settings.person,
      question: input.question,
      status,
      sentences,
      sources,
      rating: null,
      resolution: null,
    });
    return {
      question_id,
      conversation_id,
      database_version: VERSION,
      read_up_to: READ_UP_TO,
      status,
      ai_program: status === 'answered' || status === 'not_in_passages' ? 'claude' : null,
      sentences,
      sources,
      found:
        status === 'ai_late' || status === 'ai_failed'
          ? found.map(({ rank, passages, copies, ...ref }) => ref)
          : [],
      can_widen: status === 'not_in_passages' && !input.widen,
    };
  },

  async update_answer({ question_id, rating }) {
    await wait(150);
    const i = log.findIndex((e) => e.question_id === question_id);
    const e = log[i] ?? fail('not_found', '질문을 찾을 수 없습니다.');
    if (e.rating) fail('already_rated', '이미 평가한 답입니다.');
    return (log[i] = { ...e, rating });
  },

  async list_project_files({ project_id }) {
    needData();
    await wait(200);
    return { files: filesOf(project_id) };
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
      file_server: scenario.get() !== 'server_down',
    };
  },

  async copy_database(onProgress) {
    needServer();
    for (const what of ['documents', 'search'] as const)
      for (let percent = 0; percent <= 100; percent += 10) {
        onProgress(what, percent);
        await wait(180);
      }
    if (scenario.get() === 'no_data') scenario.set('answered');
  },

  async open_file({ doc_id }) {
    needServer();
    documentOf(doc_id);
  },
};
