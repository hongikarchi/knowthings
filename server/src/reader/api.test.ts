import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import type { Call, Progress } from '../shared/core.ts';
import { partsPointer, schema, validLog } from '../shared/contracts.ts';
import { readerApi } from './api.ts';

test('store completed turns and one rating, restore the dialogue and sync offline lines once', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'reader-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const folder = join(home, 'office');
  await mkdir(folder);
  await writeFile(join(folder, partsPointer), '{}');
  let historyCount = 0;
  const call: Call = async <T>(op: string, input: any, progress?: Progress) => {
    assert.equal(op, 'create_answer');
    const { question_id, request, history } = input;
    if (request.question === 'stop') throw { code: 'stopped' };
    historyCount = history?.length ?? 0;
    if (history) progress?.({ step: 'search', standalone: '숲은 어디인가요?' });
    return {
      question_id,
      conversation_id: request.conversation_id ?? question_id,
      read_up_to: '2026-01-01',
      database_version: 'v1',
      status: 'no_match',
      sentences: [],
      sources: [],
      found: [],
      ai_program: null,
      can_widen: false,
    } as T;
  };
  let api = readerApi(home, call);
  const use = (op: string, input: unknown = {}) => api.handle(op, input, () => {}) as Promise<any>;
  const person = '견본';
  const set = (person: string) => use('update_settings', { person, database_folder: folder });
  await set(person);
  const ask = (q: string, id?: string) =>
    use('create_answer', { question: q, request_id: 'r', conversation_id: id });
  const { question_id } = await ask('숲은?');
  await assert.rejects(ask('stop'), { code: 'stopped' });
  await set('다른 사람');
  await assert.rejects(use('update_answer', { question_id, rating: 'bad' }), {
    code: 'not_the_asker',
  });
  await assert.rejects(ask('어디?', question_id), { code: 'not_found' });
  await set(person);
  // Windows cannot rename the share while a diagnostic append is in flight.
  await api.syncDiagnostics();
  await rename(folder, folder + '-offline');
  const rate = () => use('update_answer', { question_id, rating: 'good' });
  const [first, second] = await Promise.allSettled([rate(), rate()]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.status === 'rejected' && second.reason.code, 'already_rated');
  await api.syncDiagnostics();
  api = readerApi(home, call);
  await ask('어디?', question_id);
  assert.equal(historyCount, 1);
  const entries = (await use('get_conversation', { conversation_id: question_id })).entries;
  assert.deepEqual(
    entries.map((e: any) => e.rating),
    ['good', null],
  );
  assert.equal(entries[1].standalone, '숲은 어디인가요?');
  assert.ok(
    schema('reader.openapi.json#/components/schemas/GetConversationOutput')(
      JSON.parse(JSON.stringify({ entries })),
    ),
  );
  assert.equal(
    (await use('list_questions', { person, text: '숲', rating: 'good' })).entries.length,
    1,
  );
  await api.syncDiagnostics();
  await rename(folder + '-offline', folder);
  await ask('셋째', question_id);
  assert.equal((await use('list_conversations')).conversations[0].count, 3);
  const dir = join(folder, 'questions');
  const files = await readdir(dir);
  assert.match(files[0], /^\d{4}-\d{2}-\d{2}_.+\.jsonl$/);
  const lines = (await readFile(join(dir, files[0]), 'utf8'))
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s));
  assert.equal(lines.length, 4);
  assert.ok(lines.every((row) => validLog(row)));
  const resolved = {
    kind: 'resolution',
    pc: 'desk',
    question_id,
    person: '담당자',
    at: new Date().toISOString(),
  };
  for (const doc_id of [1, 2]) {
    await appendFile(
      join(dir, '2026-01-01_desk.jsonl'),
      JSON.stringify({ ...resolved, doc_id }) + '\n',
    );
  }
  const byId = await use('list_questions', { question_id });
  assert.equal(byId.entries[0].resolution.doc_id, 2);
  await api.syncDiagnostics();
});

test('reject duplicate request ids and cancel the right answer without a log entry', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'cancel-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  let rejectAnswer: (error: unknown) => void;
  let target: string | undefined;
  const call: Call = async <T>(op: string, input: any, _progress?: Progress, id?: string) => {
    if (op === 'create_answer') {
      target = id;
      return new Promise<T>((_, reject) => {
        rejectAnswer = reject;
      });
    }
    assert.equal(op, 'stop');
    assert.ok(target);
    assert.equal(input.target_id, target);
    rejectAnswer({ code: 'stopped' });
    return {} as T;
  };
  const { handle, prepareQuit } = readerApi(home, call);
  const use = (op: string, input: unknown = {}) => handle(op, input, () => {});
  await use('update_settings', { person: '예시', database_folder: home });
  const ask = () => use('create_answer', { request_id: 'r', question: '언제?' });
  const answer = ask();
  assert.equal(prepareQuit(), false);
  await assert.rejects(ask(), { code: 'request_running' });
  await assert.rejects(use('stop_answer', { request_id: 'wrong' }), { code: 'not_found' });
  await use('stop_answer', { request_id: 'r' });
  await assert.rejects(answer, { code: 'stopped' });
  assert.deepEqual(await use('list_questions'), { entries: [], next_cursor: null });
  assert.equal(prepareQuit(), true);
  await assert.rejects(ask(), { code: 'request_running' });
});

test('quit at once while a copy runs, and start none after it', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'quit-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const api = readerApi(home, async () => assert.fail('No published database'));
  const use = (op: string, input: unknown = {}) => api.handle(op, input, () => {});
  await use('update_settings', { person: '예시', database_folder: home });
  const copy = use('copy_database');
  assert.equal(api.prepareQuit(), true);
  await assert.rejects(copy, { code: 'no_server' });
  api.refresh();
  assert.equal(api.prepareQuit(), true);
  await assert.rejects(use('copy_database'), { code: 'request_running' });
  await api.syncDiagnostics();
  // Nothing failed, so there is nothing to diagnose.
  assert.equal(existsSync(join(home, 'diagnostics')), false);
});

test('a lost connection is tried again after 1, 2, 4 minutes; a bad file is not', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'retry-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  let damaged = false;
  const call: Call = async <T>(op: string) => {
    if (op === 'load_model') return {} as T;
    assert.equal(op, 'copy_database');
    if (damaged) throw { code: 'core_failed', message: '원본과 다릅니다.' };
    return { database: { database_version: 'v1' }, received_bytes: 0 } as T;
  };
  const api = readerApi(home, call);
  const use = (op: string, input: unknown = {}) => api.handle(op, input, () => {});
  const version = async () => ((await use('get_database')) as any).database_version;
  // Failed tries, as the diagnostics count them.
  const tries = async () => (await api.diagnostics()).split('"kind":"error"').length - 1;
  async function until(done: () => Promise<boolean>, ms = 5000) {
    for (const end = Date.now() + ms; Date.now() < end && !(await done());)
      await new Promise((r) => setImmediate(r));
  }
  await use('update_settings', { person: '예시', database_folder: home });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await assert.rejects(use('copy_database'), { code: 'no_server' });
  for (const [failed, minutes] of [1, 2].entries()) {
    t.mock.timers.tick(minutes * 60000 - 1);
    await until(async () => false, 50);
    assert.equal(await tries(), failed + 1);
    t.mock.timers.tick(1);
    await until(async () => (await tries()) === failed + 2);
    assert.equal(await tries(), failed + 2);
  }
  // The model is on this PC already.
  await mkdir(join(home, 'model'));
  await writeFile(join(home, 'model', 'm.onnx'), 'model');
  const sha256 = '0'.repeat(64);
  const pointer = { version: 'v1', sha256, model: { name: 'm.onnx', size: 5, sha256 } };
  await writeFile(join(home, partsPointer), JSON.stringify(pointer));
  t.mock.timers.tick(4 * 60000);
  await until(async () => (await version()) === 'v1');
  assert.equal(await version(), 'v1');
  await until(async () => false, 50);
  damaged = true;
  await assert.rejects(use('copy_database'), { code: 'core_failed', message: /원본/ });
  t.mock.timers.tick(3600000);
  await until(async () => false, 50);
  assert.equal(await tries(), 4);
  await api.syncDiagnostics();
});

test('only the conversation the AI still remembers goes on without its history', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'live-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  let turns: number | undefined;
  let during = async () => {};
  const call: Call = async <T>(_op: string, { question_id, request, history }: any) => {
    turns = history?.length;
    await during();
    if (request.question === 'fail') throw { code: 'core_failed' };
    return {
      question_id,
      conversation_id: request.conversation_id ?? question_id,
      read_up_to: '2026-01-01',
      database_version: 'v1',
      status: 'not_in_passages',
      sentences: [],
      sources: [],
      found: [],
      ai_program: 'claude',
      can_widen: true,
    } as T;
  };
  const api = readerApi(home, call);
  const use = (op: string, input: unknown = {}) => api.handle(op, input, () => {}) as Promise<any>;
  const set = (person: string) => use('update_settings', { person, database_folder: home });
  const ask = (conversation_id?: string, question = '언제?', widen?: string) =>
    use('create_answer', { request_id: 'r', question, conversation_id, widen });
  // The number of earlier turns sent along, none when the AI still has them.
  const sent = async (conversation_id: string) => (await ask(conversation_id), turns);
  await set('견본');
  const { question_id: first } = await ask();
  assert.equal(await sent(first), undefined);
  assert.equal(await sent(first), undefined);
  await ask(first, '언제?', first);
  assert.equal(turns, 3);
  assert.equal(await sent(first), undefined);

  await use('get_conversation', { conversation_id: first });
  assert.equal(await sent(first), 5);
  await set('견본');
  assert.equal(await sent(first), 6);
  await api.restore();
  assert.equal(await sent(first), 7);
  await assert.rejects(ask(first, 'fail'), { code: 'core_failed' });
  assert.equal(await sent(first), 8);

  const { question_id: second } = await ask();
  assert.equal(await sent(first), 9);
  assert.equal(await sent(second), 1);

  // Settings saved while an answer is being written.
  during = () => set('견본');
  await ask(first);
  during = async () => {};
  assert.equal(await sent(first), undefined);
  during = () => set('다른 사람');
  await ask(first);
  during = async () => {};
  await assert.rejects(ask(first), { code: 'not_found' });
  await set('견본');
  assert.equal(await sent(first), 13);
  await api.syncDiagnostics();
});

test('an answer by words alone is out and in the log until the next one takes its place', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'draft-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  let turns: number | undefined;
  let first = {};
  let second = Promise.withResolvers<string | void>();
  const call: Call = async <T>(_op: string, input: any, progress?: Progress) => {
    const { question_id, request, history } = input;
    turns = history?.length;
    const answer = (text: string) => ({
      question_id,
      conversation_id: request.conversation_id ?? question_id,
      read_up_to: '2026-01-01',
      database_version: 'v1',
      status: 'answered',
      sentences: [{ text, checked: true, citations: [] }],
      sources: [],
      found: [],
      ai_program: 'claude',
      can_widen: false,
    });
    if (request.question !== '낱말') return answer('답') as T;
    progress!({ draft: { ...answer('첫 답'), ...first } });
    const status = await second.promise;
    const none = { status, sentences: [], ai_program: null };
    return { ...answer('새 답'), ...(status && none) } as T;
  };
  const api = readerApi(home, call);
  const use = (op: string, input: unknown = {}, progress: Progress = () => {}) =>
    api.handle(op, input, progress) as Promise<any>;
  await use('update_settings', { person: '견본', database_folder: home });
  // Resolves with the first answer. The second one follows.
  async function ask(request_id: string, conversation_id?: string) {
    const draft = Promise.withResolvers<any>();
    const input = { request_id, question: '낱말', conversation_id };
    const last = use('create_answer', input, (p) => draft.resolve(p.draft));
    last.catch(() => {});
    return { draft: await draft.promise, last };
  }
  const follow = async (conversation_id: string) => {
    await use('create_answer', { request_id: 'f', question: '그다음은?', conversation_id });
    return turns;
  };
  const logged = async () =>
    (await use('list_questions')).entries.map((e: any) => [e.question, e.sentences[0].text]);

  const { draft, last } = await ask('a');
  const id = draft.conversation_id;
  assert.deepEqual(await logged(), [['낱말', '첫 답']]);
  // The AI wrote the first answer in this conversation, and a question after it goes on from there.
  assert.equal(await follow(id), undefined);
  second.resolve();
  assert.equal((await last).sentences[0].text, '새 답');
  // The question keeps its place before the one that followed.
  assert.deepEqual(await logged(), [
    ['그다음은?', '답'],
    ['낱말', '새 답'],
  ]);
  assert.equal(await follow(id), undefined);

  // The conversation does not know the second answer, so the next question brings it along.
  await (
    await ask('b', id)
  ).last;
  assert.equal(await follow(id), 4);

  // When no second answer comes, or the AI could not write it, the first one stays.
  for (const code of ['no_server', 'ai_failed', 'ai_late']) {
    second = Promise.withResolvers();
    const failing = await ask(code, id);
    if (code === 'no_server') second.reject({ code });
    else second.resolve(code);
    await assert.rejects(failing.last, { code });
    assert.deepEqual((await logged())[0], ['낱말', '첫 답']);
    assert.equal(await follow(id), undefined);
  }

  // So does a first answer that ended early. The next question brings what it said.
  first = { status: 'ai_late', ai_program: null };
  second = Promise.withResolvers();
  const cut = await ask('cut', id);
  second.resolve('ai_failed');
  await assert.rejects(cut.last, { code: 'ai_failed' });
  assert.deepEqual((await logged())[0], ['낱말', '첫 답']);
  assert.ok((await follow(id))! > 0);
  first = {};

  // Waiting for a second answer does not keep the program open.
  second = Promise.withResolvers();
  const waiting = await ask('d', id);
  assert.equal(api.prepareQuit(), true);
  second.resolve();
  await waiting.last;
  const lines = (await api.diagnostics()).trim().split('\n');
  const events = lines.map((line) => JSON.parse(line).event);
  assert.equal(events.filter((e) => e.words_only).length, 7);
  const failed = events.filter((e) => e.kind === 'question' && e.outcome !== 'answer');
  assert.deepEqual(
    failed.map((e) => e.outcome),
    ['error', 'error', 'timeout', 'timeout', 'error'],
  );
  await api.syncDiagnostics();
});
