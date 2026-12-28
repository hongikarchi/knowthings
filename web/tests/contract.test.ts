// The sample answers in the contracts' own shapes, so that the real server can take its place unseen.
import { afterEach, expect, test, vi } from 'vitest';
import admin from '../../contracts/admin.openapi.json';
import reader from '../../contracts/reader.openapi.json';
import { sampleKeeper } from '../src/lib/sample/keeper';
import { sampleReader } from '../src/lib/sample/reader';
import { scenario } from '../src/lib/sample/scenario';

afterEach(() => {
  vi.useRealTimers();
  scenario.set('answered');
});

type Json = Record<string, any>;
const files: Record<string, Json> = { 'reader.openapi.json': reader, 'admin.openapi.json': admin };

const typeOk = (t: string, v: unknown) =>
  t === 'null'
    ? v === null
    : t === 'integer'
      ? Number.isInteger(v)
      : t === 'array'
        ? Array.isArray(v)
        : t === 'object'
          ? v !== null && typeof v === 'object' && !Array.isArray(v)
          : typeof v === t;

/** The ways `v` breaks the schema: the keywords the contracts use for an answer. */
function broken(file: string, s: Json, v: any, at = '$'): string[] {
  if (typeof s === 'boolean') return s ? [] : [at];
  if (s.$ref) {
    const [target, pointer] = (s.$ref as string).split('#');
    const name = target || file;
    const node = pointer!
      .split('/')
      .slice(1)
      .reduce((n: Json, key) => n[key], files[name]!);
    return broken(name, node, v, at);
  }
  if (s.oneOf) {
    const tries = (s.oneOf as Json[]).map((o) => broken(file, o, v, at));
    if (tries.filter((t) => !t.length).length !== 1) return [at, ...tries.flat()];
  }
  if (s.type && ![s.type].flat().some((t: string) => typeOk(t, v))) return [`${at}: not ${s.type}`];
  const wrong: string[] = (s.allOf ?? []).flatMap((o: Json) => broken(file, o, v, at));
  if ('const' in s && s.const !== v) wrong.push(at);
  if (s.enum && !s.enum.includes(v)) wrong.push(`${at}: not one of ${s.enum}`);
  if (s.pattern && typeof v === 'string' && !new RegExp(s.pattern).test(v))
    wrong.push(`${at}: ${v}`);
  if (Array.isArray(v) && s.items)
    v.forEach((x, i) => wrong.push(...broken(file, s.items, x, `${at}[${i}]`)));
  if (typeOk('object', v)) {
    for (const key of s.required ?? []) if (!(key in v)) wrong.push(`${at}: no ${key}`);
    for (const [key, x] of Object.entries(v))
      if (s.properties && key in s.properties)
        wrong.push(...broken(file, s.properties[key], x, `${at}.${key}`));
      else if (s.additionalProperties === false) wrong.push(`${at}: unexpected ${key}`);
  }
  return wrong;
}

const fits = (file: string, operation: string, answer: unknown) => {
  const { content } = files[file]!.paths[`/api/${operation}`].post.responses[200];
  const { schema } = content['application/json'] ?? content['application/x-ndjson'];
  expect(broken(file, schema, answer), operation).toEqual([]);
};

test('the reader sample answers as the contract says', async () => {
  const file = 'reader.openapi.json';
  const question = '가나다 주택의 설계비는 얼마였나요?';
  vi.useFakeTimers();
  const steps: string[] = [];
  const task = sampleReader.create_answer({ question, request_id: 'a' }, (progress) => {
    steps.push(progress.step);
    fits(file, 'create_answer', { progress });
  });
  await vi.runAllTimersAsync();
  const answer = await task;
  expect(steps).toEqual(['search', 'write', 'write', 'write', 'check']);
  vi.useRealTimers();
  const { question_id } = answer;
  fits(file, 'create_answer', { answer });
  const conversations = await sampleReader.list_conversations();
  fits(file, 'list_conversations', conversations);
  const own = await sampleReader.get_conversation({ conversation_id: answer.conversation_id });
  fits(file, 'get_conversation', own);
  expect(own.entries[0]!.question_id).toBe(question_id);
  fits(file, 'prepare_answer', await sampleReader.prepare_answer({}));
  fits(file, 'get_connection', await sampleReader.get_connection());
  const settings = await sampleReader.get_settings();
  fits(file, 'get_settings', settings);
  fits(file, 'update_settings', await sampleReader.update_settings(settings));
  fits(file, 'open_file', await sampleReader.open_file({ doc_id: 101, what: 'folder' }));
  const page = await sampleReader.list_project_files({ project_id: 1, limit: 1 });
  fits(file, 'list_project_files', page);
  expect(page.files).toHaveLength(1);
  const next = await sampleReader.list_project_files({ project_id: 1, cursor: page.next_cursor! });
  fits(file, 'list_project_files', next);
  expect(next.files[0]!.file_id).not.toBe(page.files[0]!.file_id);
  expect(next.next_cursor).toBeNull();
  fits(file, 'update_answer', await sampleReader.update_answer({ question_id, rating: 'good' }));
  fits(file, 'search_documents', await sampleReader.search_documents({ question }));
  fits(
    file,
    'get_document',
    await sampleReader.get_document({ doc_id: 101, database_version: answer.database_version }),
  );
  await expect(
    sampleReader.get_document({ doc_id: 101, database_version: 'gone' }),
  ).rejects.toMatchObject({ code: 'not_found' });
  fits(file, 'list_projects', await sampleReader.list_projects({ text: '주택' }));
  const all = await sampleReader.list_projects({});
  fits(file, 'list_projects', all);
  expect(all.projects.length).toBeGreaterThan(1);
  fits(file, 'get_project', await sampleReader.get_project({ project_id: 1 }));
  fits(file, 'list_questions', await sampleReader.list_questions({}));
  fits(file, 'get_database', await sampleReader.get_database());
}, 15000);

test('so does the sample while the data arrives', async () => {
  const file = 'reader.openapi.json';
  for (const state of ['arriving', 'arriving_offline', 'no_space', 'copying'] as const) {
    scenario.set(state);
    fits(file, 'get_database', await sampleReader.get_database());
  }
  scenario.set('model_late');
  vi.useFakeTimers();
  const steps: string[] = [];
  const task = sampleReader.create_answer(
    { question: '가나다 주택의 설계비는 얼마였나요?', request_id: 'late' },
    (progress) => {
      steps.push(progress.step);
      fits(file, 'create_answer', { progress });
    },
    (draft) => {
      steps.push('draft');
      fits(file, 'create_answer', { draft });
    },
  );
  await vi.runAllTimersAsync();
  await task;
  expect(steps).toEqual(['wait', 'search', 'write', 'write', 'write', 'check', 'draft']);
});

test('the answer holds the sentences that were sent, however it ended', async () => {
  const file = 'reader.openapi.json';
  for (const [state, status, count] of [
    ['answered', 'answered', 2],
    ['unchecked', 'answered', 2],
    ['at_once', 'answered', 2],
    ['cut', 'ai_late', 1],
    ['late', 'ai_late', 0],
  ] as const) {
    scenario.set(state);
    vi.useFakeTimers();
    const sent: unknown[] = [];
    const task = sampleReader.create_answer(
      { question: '가나다 주택의 설계비는 얼마였나요?', request_id: state },
      (progress) => {
        fits(file, 'create_answer', { progress });
        if ('sentence' in progress) sent.push(progress.sentence);
      },
    );
    await vi.runAllTimersAsync();
    const answer = await task;
    vi.useRealTimers();
    fits(file, 'create_answer', { answer });
    expect([answer.status, sent.length], state).toEqual([status, count]);
    expect(answer.sentences).toEqual(sent);
  }
});

test('the keeper sample answers as the contract says', async () => {
  const file = 'admin.openapi.json';
  const archive = await sampleKeeper.get_archive();
  fits(file, 'get_archive', archive);
  fits(
    file,
    'list_project_files',
    await sampleKeeper.list_project_files({ folder_name: archive.projects[0]!.folder_name }),
  );
  fits(file, 'get_document', await sampleKeeper.get_document({ doc_id: 101 }));
  fits(file, 'open_file', await sampleKeeper.open_file({ doc_id: 101, what: 'file' }));
  const settings = await sampleKeeper.get_settings();
  fits(file, 'get_settings', settings);
  fits(file, 'update_settings', await sampleKeeper.update_settings(settings));
  fits(file, 'update_database', await sampleKeeper.update_database({ dry_run: true }));
  const bad = await sampleKeeper.list_bad_answers();
  fits(file, 'list_bad_answers', bad);
  const { question_id } = bad.entries[0]!;
  fits(file, 'list_candidates', await sampleKeeper.list_candidates({ question_id }));
  const resolved = await sampleKeeper.update_bad_answer({ question_id, doc_id: null });
  fits(file, 'update_bad_answer', resolved);
  expect((await sampleKeeper.list_bad_answers()).entries).toHaveLength(bad.entries.length - 1);
}, 10000);

test('stopping a follow-up ends the stream without adding a question', async () => {
  const file = 'reader.openapi.json';
  const { conversations } = await sampleReader.list_conversations();
  const { conversation_id, count } = conversations[0]!;
  const request_id = 'cancel';
  const task = sampleReader.create_answer({ request_id, conversation_id, question: '언제?' });
  fits(file, 'stop_answer', await sampleReader.stop_answer({ request_id }));
  await expect(task).rejects.toMatchObject({ code: 'stopped' });
  const { entries } = await sampleReader.get_conversation({ conversation_id });
  expect(entries).toHaveLength(count);
});

test('receiving ends with the first part, and the rest and later copies report their progress', async () => {
  vi.useFakeTimers();
  const file = 'reader.openapi.json';
  scenario.set('no_data');
  const task = sampleReader.copy_database((progress) => {
    fits(file, 'copy_database', { progress });
  });
  fits(file, 'get_database', await sampleReader.get_database());
  await vi.runAllTimersAsync();
  const database = await task;
  fits(file, 'copy_database', { database });
  expect(database.partial).toBe(true);
  expect(database.progress).toBeTruthy();
  scenario.set('copying');
  const later = await sampleReader.get_database();
  fits(file, 'get_database', later);
  expect(later.database_version).toBeTruthy();
  expect(later.progress).toBeTruthy();
});

test('the keeper can stop an update and inspect a later result', async () => {
  vi.useFakeTimers();
  const file = 'admin.openapi.json';
  fits(file, 'update_database', await sampleKeeper.update_database({}));
  fits(file, 'get_update', await sampleKeeper.get_update());
  fits(file, 'stop_update', await sampleKeeper.stop_update());
  expect((await sampleKeeper.get_update()).state).toBe('stopped');
  await sampleKeeper.update_database({});
  vi.advanceTimersByTime(20000);
  const run = await sampleKeeper.get_update();
  fits(file, 'get_update', run);
  expect(run.state).toBe('done');
  expect(run.failed[0]!.why).toBeTruthy();
});
