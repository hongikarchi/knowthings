import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { basename, join } from 'node:path';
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
import { pointerFile, schema, validLog } from '../shared/contracts.ts';
import { readerApi } from './api.ts';

test('store completed turns and one rating, restore the dialogue and sync offline lines once', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'reader-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const folder = join(home, 'office');
  await mkdir(folder);
  const file = (name: string) => ({ name, sha256: '0'.repeat(64) });
  await writeFile(
    join(folder, pointerFile),
    JSON.stringify({ database: file('db'), model: file('model') }),
  );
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

test('guard manual and automatic copies from folder lookup through exit', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'quit-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const api = readerApi(home, async () => assert.fail('No published database'));
  const use = (op: string, input: unknown = {}) => api.handle(op, input, () => {});
  await use('update_settings', { person: '예시', database_folder: home });
  const copy = use('copy_database');
  assert.equal(api.prepareQuit(), false);
  await assert.rejects(copy, { code: 'no_server' });
  api.refresh();
  assert.equal(api.prepareQuit(), false);
  await assert.rejects(use('copy_database'), { code: 'no_server' });
  assert.equal(api.prepareQuit(), true);
  api.refresh();
  assert.equal(api.prepareQuit(), true);
  await assert.rejects(use('copy_database'), { code: 'request_running' });
  await api.syncDiagnostics();
});

test('a lost connection is tried again after 1, 2, 4 minutes; a bad file is not', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'retry-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const opened: string[] = [];
  const call: Call = async <T>(_op: string, input: any) => {
    const database_version = basename(input.database_file);
    opened.push(database_version);
    return { database_version } as T;
  };
  const api = readerApi(home, call);
  const use = (op: string, input: unknown = {}) => api.handle(op, input, () => {});
  const file = (name: string, sha256 = hash('sha256', name)) => ({ name, sha256 });
  async function publish(name: string, sha256?: string) {
    await writeFile(join(home, name), name);
    await writeFile(join(home, 'model'), 'model');
    await writeFile(
      join(home, pointerFile),
      JSON.stringify({ database: file(name, sha256), model: file('model') }),
    );
  }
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
  await publish('v1');
  t.mock.timers.tick(4 * 60000);
  await until(async () => opened.length === 1);
  assert.deepEqual(opened, ['v1']);
  await publish('v2', '0'.repeat(64));
  await assert.rejects(use('copy_database'), { code: 'no_server', message: /원본/ });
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
