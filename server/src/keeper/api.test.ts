import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { json } from 'node:stream/consumers';
import { test } from 'node:test';
import { admin, badInput, coreFailed, noServer, notFound } from '../shared/contracts.ts';
import type { Call, Progress } from '../shared/core.ts';
import { http } from '../shared/http.ts';
import { folderOnly } from '../shared/open.ts';
import { save } from '../shared/settings.ts';
import { keeperApi } from './api.ts';

const none: Call = async <T>() => ({}) as T;

test('configure on restart and keep a live update independent of the start request', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'keeper-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const settings = {
    archive_folders: [join(home, 'archive')],
    publish_folder: join(home, 'office'),
    spreadsheet: '',
  };
  const preview = {
    dry_run: true,
    added: ['a.txt'],
    changed: [],
    moved: [],
    removed: [],
    minutes: 1,
  };
  const plan = { ...preview, dry_run: false };
  let send: Progress;
  let job: ReturnType<typeof Promise.withResolvers<unknown>>;
  let target: string | undefined;
  const call: Call = async <T>(op: string, input: any, progress?: Progress, id?: string) => {
    if (op === 'configure') assert.deepEqual(input, settings);
    else if (op === 'update_database') {
      if (input.dry_run) return preview as T;
      target = id;
      send = progress!;
      job = Promise.withResolvers();
      return job.promise as Promise<T>;
    } else {
      assert.equal(op, 'stop');
      assert.ok(target);
      assert.equal(input.target_id, target);
      job.resolve({ ...snapshot, state: 'stopped', seconds_left: 0 });
    }
    return {} as T;
  };
  const published: string[] = [];
  const search: Call = async <T>(op: string, { folder }: any) => {
    assert.equal(op, 'copy_database');
    published.push(folder);
    return {} as T;
  };
  const api = keeperApi(home, home, call, search);
  const use = (op: string, input = {}) => api.handle(op, input, () => {}) as Promise<any>;
  const state = () => use('get_update');
  assert.equal((await state()).state, 'none');
  await assert.rejects(
    use('update_settings', { ...settings, publish_folder: 'relative' }),
    badInput,
  );
  await use('update_settings', settings);
  await keeperApi(home, home, call, none).configure();
  assert.deepEqual(await use('update_database', { dry_run: true }), preview);
  assert.equal((await state()).state, 'none');
  const start = use('update_database');
  const snapshot = { ...(await state()), step: 'read', files_to_do: 1, seconds_left: 40 };
  assert.equal(snapshot.state, 'running');
  const restarted = keeperApi(home, home, call, none);
  assert.equal(((await restarted.handle('get_update', {}, () => {})) as any).state, 'stopped');
  send!(plan);
  assert.deepEqual(await start, plan);
  send!(snapshot);
  assert.deepEqual(await state(), snapshot);
  await assert.rejects(use('update_database'), { code: 'update_running' });
  await use('stop_update');
  assert.equal((await state()).state, 'stopped');
  await assert.rejects(use('stop_update'), notFound);
  const resume = use('update_database');
  send!(plan);
  await resume;
  const done = {
    ...snapshot,
    state: 'done',
    step: 'publish',
    files_done: 1,
    read: 1,
    partial: ['a.txt'],
    seconds_left: 0,
  };
  job!.resolve(done);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    await keeperApi(home, home, call, none).handle('get_update', {}, () => {}),
    done,
  );
  // For the folder of the settings, and for the version that the update published.
  assert.deepEqual(published, [settings.publish_folder, settings.publish_folder]);
  const failed = use('update_database');
  job!.reject(coreFailed);
  await assert.rejects(failed, coreFailed);
  assert.equal((await state()).state, 'failed');
});

test('open originals from the server of the folder in the settings', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'keeper-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const document = { path: 'docs/setup.exe', file_name: 'setup.exe' };
  const call: Call = async <T>() => document as T;
  // Settings are read when the program starts.
  const open = async () =>
    keeperApi(home, home, none, call).handle('open_file', { doc_id: 1, what: 'file' }, () => {});
  await assert.rejects(open(), noServer);
  save(join(home, 'settings.json'), {
    archive_folders: [home],
    publish_folder: '\\\\example-host\\updates\\data',
    spreadsheet: '',
  });
  // The folder gave a server; only then does the kind of the file count.
  await assert.rejects(open(), folderOnly);
});

test('expose exactly the keeper tools with their contract hints', async (t) => {
  const server = http('admin', '.', async () => ({})).listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const version = '2026-07-28';
  const req = request('http://127.0.0.1:' + address.port + '/mcp', {
    method: 'POST',
    headers: {
      Host: new URL(admin.servers[0].url).host,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': version,
      'Mcp-Method': 'tools/list',
    },
  });
  req.end(
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: {
        _meta: {
          'io.modelcontextprotocol/protocolVersion': version,
          'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    }),
  );
  const [res] = await once(req, 'response');
  const { result } = (await json(res)) as any;
  const expected = Object.values(admin.paths).flatMap(({ post }: any) =>
    post['x-mcp'] ? [[post.operationId, post['x-mcp']]] : [],
  );
  assert.deepEqual(
    Object.fromEntries(result.tools.map((tool: any) => [tool.name, tool.annotations])),
    Object.fromEntries(expected),
  );
});
