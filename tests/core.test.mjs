import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, files } from './schema.mjs';

const core = 'core.schema.json';
const reader = 'reader.openapi.json';
const admin = 'admin.openapi.json';
const message = (line) => check(core, files[core], line);
const valid = (line) => assert.deepEqual(message(line), [], JSON.stringify(line));
const invalid = (line) => assert.notDeepEqual(message(line), [], JSON.stringify(line));
const event = (op, line) => {
  const stream = files[reader].paths[`/api/${op}`].post.responses[200].content['application/x-ndjson'];
  return check(reader, stream.schema, line);
};

test('the two executables take different requests and share document access', () => {
  const defs = files[core].$defs;
  const search = { id: 's', op: 'search_documents', input: { question: '제출일은?' } };
  const configure = { id: 'k', op: 'configure', input: { archive_folders: ['sample'], publish_folder: 'out', spreadsheet: 'sample.xlsx' } };
  for (const [own, other, request] of [
    [defs.ReaderRequest, defs.KeeperRequest, search],
    [defs.KeeperRequest, defs.ReaderRequest, configure],
  ]) {
    valid(request);
    assert.deepEqual(check(core, own, request), []);
    assert.notDeepEqual(check(core, other, request), []);
  }
  valid({ id: 'd', op: 'get_document', input: { doc_id: 1, database_version: 'v1' } });
  invalid({ id: 'd', op: 'open_file', input: { doc_id: 1, what: 'file' } });
  invalid({ ...search, input: { doc_id: 1 } });
});

test('reader: the window gets the rewrite and the documents before the checked answer', () => {
  const turn = { id: 'a', op: 'create_answer' };
  const failure = { progress: { attempted: 'codex' } };
  valid({ ...turn, ...failure });
  assert.notDeepEqual(event('create_answer', failure), []);
  invalid({ ...turn, progress: { attempted: 'codex', text: 'private' } });
  const request = { request_id: 'attempt', question: '언제?', conversation_id: 'q1' };
  const input = { request, question_id: 'q2' };
  valid({ ...turn, input });
  invalid({ ...turn, input: { ...input, request: { question: '언제?' } } });
  const ref = {
    doc_id: 3, file_id: 3, project: null, path: 'sample.txt', file_name: 'sample.txt',
    kind: 'txt', date: null, date_precision: null, part: null,
  };
  const text = '3월 5일';
  const passage = { start_byte: 0, byte_length: Buffer.byteLength(text) };
  const documents = [{ ...ref, rank: 1, copies: [], passages: [{ ...passage, text }] }];
  const answer = {
    question_id: 'q2', conversation_id: 'q1', database_version: 'v1', read_up_to: '2026-12-15',
    status: 'answered', ai_program: 'claude', sources: [{ ...ref, number: 1 }], found: [], can_widen: false,
    sentences: [{ text: '3월 5일입니다.', checked: true, citations: [{ source: 1, quote: null, passage }] }],
  };
  for (const progress of [
    { step: 'understand' }, { step: 'search', standalone: '제출일은 언제인가요?' },
    { step: 'write', documents, database_version: 'v1' }, { step: 'check' },
  ]) {
    valid({ ...turn, progress });
    assert.deepEqual(event('create_answer', { progress }), []);
  }
  valid({ ...turn, result: answer });
  assert.deepEqual(event('create_answer', { answer }), []);
  invalid({ ...turn, progress: { step: 'write' } });
  invalid({ ...turn, result: answer, progress: { step: 'check' } });
  // An answer found by words alone goes ahead of the one that takes its place.
  valid({ ...turn, progress: { draft: answer } });
  assert.deepEqual(event('create_answer', { draft: answer }), []);
  delete answer.sentences[0].citations[0].passage;
  invalid({ ...turn, result: answer });
});

test('a stop has its own id and the original request gets a terminal reply', () => {
  const stop = { id: 'b', op: 'stop' };
  valid({ ...stop, input: { target_id: 'a' } });
  const error = { code: 'stopped', message: '답 쓰기를 멈췄습니다.' };
  valid({ id: 'a', error });
  assert.deepEqual(event('create_answer', { error }), []);
  valid({ ...stop, result: {} });
  invalid({ ...stop, input: {} });
  invalid({ error });
  invalid({ ...stop, result: {}, error });
  invalid({ id: 'a', error: { ...error, code: 'unknown' } });
});

test('keeper: preview, acceptance, running snapshots and final results are distinct', () => {
  const update = { id: 'u', op: 'update_database' };
  const changes = { added: ['sample.txt'], changed: [], moved: [], removed: [], minutes: 2 };
  valid({ ...update, input: { dry_run: true } });
  valid({ ...update, result: { ...changes, dry_run: true } });
    valid({ ...update, result: { ...changes, dry_run: true, retry: ['deferred.pdf'], added_count: 200000, skipped_folders: 1 } });
    invalid({ ...update, result: { ...changes, dry_run: true, skipped_folders: -1 } });
  invalid({ ...update, result: { ...changes, dry_run: true, retry: [1] } });
  valid({ ...update, input: {} });
  valid({ ...update, progress: { ...changes, dry_run: false } });
  invalid({ ...update, progress: { ...changes, dry_run: true } });
  const run = { state: 'running', step: 'read', files_done: 0, files_to_do: 1, seconds_left: 50, read: 0, failed: [] };
  valid({ ...update, progress: run });
  invalid({ ...update, result: run });
  const end = { ...run, seconds_left: 0, state: 'stopped' };
  valid({ ...update, result: end });
  invalid({ ...update, progress: end });
  const error = { code: 'no_server', message: '회사 서버에 연결할 수 없습니다.' };
  valid({ ...update, result: { ...end, state: 'failed', error } });
  invalid({ ...update, result: { ...end, state: 'failed' } });
  const done = { ...end, state: 'done', step: 'publish', files_done: 1, failed: [{ path: 'sample.txt', why: '빈 파일' }] };
  valid({ ...update, result: done });
  invalid({ ...update, result: { ...done, failed: [{ path: 'sample.txt' }] } });
});

test('each program selects its own file page and shares the response', () => {
  const list = { id: 'p', op: 'list_project_files' };
  for (const [file, key] of [[reader, { project_id: 1 }], [admin, { folder_name: 'sample' }]]) {
    const input = { ...key, cursor: 'second', limit: 100 };
    const schema = files[file].paths['/api/list_project_files'].post.requestBody.content['application/json'].schema;
    assert.deepEqual(check(file, schema, input), []);
    valid({ ...list, input });
    invalid({ ...list, input: { ...input, limit: 0 } });
  }
  invalid({ ...list, input: { project_id: 1, folder_name: 'sample' } });
  const file = {
    file_id: 1, project: null, path: 'sample.txt', folder: '', name: 'sample.txt', extension: 'txt',
    size_bytes: 0, modified_at: '2026-12-15T10:00:00Z', date: null, date_precision: null,
    state: 'not_read', reason: 'empty', doc_ids: [],
  };
  valid({ ...list, result: { files: [file], next_cursor: null } });
  invalid({ ...list, result: { files: [{ ...file, reason: null }], next_cursor: null } });
  invalid({ ...list, result: { files: [] } });
});

test('the copy reports the whole state, and its percent is bounded', () => {
  const progress = { what: 'search', percent: 50 };
  assert.deepEqual(event('copy_database', { progress }), []);
  assert.notDeepEqual(event('copy_database', { progress: { ...progress, percent: 101 } }), []);
  const none = { database_version: null, built_at: null, read_up_to: null, copying: null, progress: null };
  const open = { id: 'v', op: 'open_database' };
  valid({ ...open, input: { home: 'parts' } });
  valid({ ...open, progress: none });
  valid({ ...open, result: none });
  valid({ id: 'm', op: 'load_model', input: { model: 'model-1.onnx', model_file: 'm.onnx' } });
  const copy = { id: 'c', op: 'copy_database' };
  valid({ ...copy, input: { folder: 'office' } });
  const database = { ...none, database_version: 'v1', built_at: '2026-12-15T10:00:00Z', read_up_to: '2026-12-15' };
  valid({ ...copy, progress: { ...database, partial: true, copying: 'v1', progress: { what: 'documents', percent: 3 } } });
  invalid({ ...copy, progress: { ...database, copying: 'v1' } });
  valid({ ...copy, result: { database, received_bytes: 3 } });
  invalid({ ...copy, result: database });
});
