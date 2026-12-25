import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { readerApi } from './api.ts';
import { publication } from './publication.ts';
import { validFolders } from './folders.ts';
import { pointerFile } from '../shared/contracts.ts';
import type { Call } from '../shared/core.ts';

const name = '\\\\example-host\\share\\data';
const number = '\\\\192.0.2.1\\share\\data';
const list = [name, number, 'Z:\\data'].join('; ');

test('validate each address in the installer and settings', () => {
  for (const packed of [true, false]) {
    assert.ok(validFolders(list, packed));
    for (const bad of ['', 'relative', 'Z:folder', '\\\\other', '\\\\?\\C:\\data', 'Z:\\..\\data'])
      assert.ok(!validFolders(name + ';' + bad, packed));
  }
  assert.ok(!validFolders('C:\\Users\\sample\\test', true));
});

test('one slow probe, a remembered alternative, then fail back in order', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'addresses-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const tried: string[] = [];
  const locate = publication(home, list, async (path) => {
    tried.push(path);
    return path === name ? setTimeout(1200, true) : true;
  });
  assert.deepEqual(await Promise.all([locate(), locate()]), [number, number]);
  assert.deepEqual(tried, [name, number]);
  tried.length = 0;
  const restart = publication(home, list, async (path) => {
    tried.push(path);
    return path === name;
  });
  assert.equal(await restart(), name);
  assert.equal(await restart(), name);
  assert.deepEqual(tried, [number, name, name]);
});

test('copies and both logs follow the working address after a disconnect', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'publication-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const a = join(home, 'one');
  const b = join(home, 'two');
  const file = (name: string) => ({
    name,
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  });
  const pointer = (path: string) => join(path, pointerFile);
  async function publish(path: string, version: string) {
    await mkdir(path);
    await writeFile(join(path, version), '');
    await writeFile(join(path, 'model'), '');
    await writeFile(
      pointer(path),
      JSON.stringify({ database: file(version), model: file('model') }),
    );
  }
  const call: Call = async <T>(op: string, input: any) => {
    if (op === 'open_database')
      return { database_version: input.database_file.split(/[\\/]/).at(-1) } as T;
    return {
      question_id: input.question_id,
      conversation_id: input.question_id,
      database_version: 'v1',
      read_up_to: '2026-01-01',
      status: 'no_match',
      ai_program: null,
      sentences: [],
      sources: [],
    } as T;
  };
  const api = readerApi(home, call);
  const run = (op: string, input = {}) => api.handle(op, input, () => {});
  await run('update_settings', { person: '예시', database_folder: a + ';' + b });
  await publish(b, 'v1');
  await run('copy_database');
  await api.syncDiagnostics();
  assert.equal((await readdir(join(b, 'diagnostics'))).length, 1);
  await rm(pointer(b));
  await assert.rejects(run('copy_database'), {
    code: 'no_server',
    message: '사무실 네트워크에 연결해 주세요.',
  });
  await run('create_answer', { request_id: 'a', question: '예시 질문' });
  await api.syncDiagnostics();
  await publish(a, 'v2');
  await run('copy_database');
  await run('create_answer', { request_id: 'b', question: '다른 질문' });
  await api.syncDiagnostics();
  assert.equal((await readdir(join(a, 'diagnostics'))).length, 1);
  assert.equal((await readdir(join(a, 'questions'))).length, 1);
  assert.equal(
    ((await run('get_database')) as { database_version: string }).database_version,
    'v2',
  );
});
