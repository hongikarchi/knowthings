import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { json } from 'node:stream/consumers';
import { admin, coreFailed, notFound, reader } from './contracts.ts';
import { http } from './http.ts';

const file = {
  file_id: 2,
  project: null,
  folder: 'sample',
  path: 'sample/a.txt',
  date: null,
  date_precision: null,
};
const database_version = 'v1';
const read_up_to = '2026-01-01';
const built_at = '2026-01-01T00:00:00Z';
const examples: Record<string, [object, object]> = {
  search_documents: [
    { question: '숲은 어디인가요?' },
    {
      database_version,
      read_up_to,
      projects: [],
      documents: [],
      project_facts: [],
      weak_match: true,
    },
  ],
  get_document: [
    { doc_id: 1, end_byte: 3 },
    {
      ...file,
      database_version,
      doc_id: 1,
      file_name: 'a.txt',
      part: null,
      kind: 'text',
      pages: null,
      char_count: 2,
      byte_count: 6,
      copies: [],
      versions: [],
      start_byte: 0,
      end_byte: 3,
      more: true,
      text: '숲',
    },
  ],
  list_projects: [{ text: '숲' }, { projects: [] }],
  get_project: [
    { project_id: 3 },
    {
      project_id: 3,
      folder_name: 'sample',
      name: '숲',
      aliases: [],
      start_month: null,
      period: null,
      use: null,
      size: null,
      client_kind: null,
      cards: [],
      files: { files: 0, read: 0, not_read: {} },
    },
  ],
  get_file: [
    { file_id: 2 },
    {
      ...file,
      name: 'a.txt',
      extension: 'txt',
      size_bytes: 6,
      modified_at: built_at,
      state: 'read',
      reason: null,
      doc_ids: [1],
    },
  ],
  check_quote: [
    { doc_id: 1, quote: '숲' },
    { database_version, found: true, matches: [{ start_byte: 0, byte_length: 3 }] },
  ],
  list_questions: [{ cursor: 'q2' }, { entries: [], next_cursor: null }],
  get_database: [{}, { database_version, read_up_to, built_at, copying: null, progress: null }],
  list_project_files: [
    { project_id: 3, limit: 1 },
    { files: [], next_cursor: null },
  ],
  get_connection: [{}, { ai_program: null, file_server: false }],
};

/** A program's server on a free port, and what its MCP endpoint answers. */
async function mcp(
  t: TestContext,
  program: 'reader' | 'admin',
  handle: Parameters<typeof http>[2],
) {
  const server = http(program, '.', handle).listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const endpoint = 'http://127.0.0.1:' + address.port + '/mcp';
  const { host } = new URL({ reader, admin }[program].servers[0].url);
  return async (method: string, params: { name?: string; arguments?: object }, from?: string) => {
    const version = '2026-07-28';
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': version,
      'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
      'io.modelcontextprotocol/clientCapabilities': {},
    };
    const req = request(endpoint, {
      method: 'POST',
      headers: {
        Host: host,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': version,
        'Mcp-Method': method,
        ...(params.name ? { 'Mcp-Name': params.name } : {}),
        ...(from ? { Origin: from } : {}),
      },
    });
    req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: { ...params, _meta } }));
    const [res] = await once(req, 'response');
    return { status: res.statusCode, body: (await json(res)) as any };
  };
}

test('MCP exposes only marked reader operations and passes inputs, results and errors through', async (t) => {
  const calls: unknown[] = [];
  const rpc = await mcp(t, 'reader', async (op, input) => {
    calls.push([op, input]);
    if (input.doc_id === 99) throw notFound;
    if (input.doc_id === 98) throw new Error('internal detail');
    return examples[op][1];
  });
  const origin = reader.servers[0].url;
  assert.equal((await rpc('tools/list', {}, 'https://other.example')).status, 403);
  const { tools } = (await rpc('tools/list', {}, origin)).body.result;
  const marked = Object.values(reader.paths).flatMap(({ post }: any) =>
    post['x-mcp'] ? [post.operationId] : [],
  );
  assert.deepEqual(tools.map((tool: any) => tool.name).sort(), marked.sort());
  const call = async (name: string, args: object) =>
    (await rpc('tools/call', { name, arguments: args })).body;
  for (const { name, description, annotations, inputSchema, outputSchema } of tools) {
    const op = reader.paths['/api/' + name].post;
    assert.equal(description, op.summary);
    assert.deepEqual(annotations, op['x-mcp']);
    assert.equal(inputSchema.type, 'object');
    assert.equal(outputSchema.type, 'object');
    const [input, output] = examples[name];
    const { result } = await call(name, input);
    assert.deepEqual(calls.pop(), [name, input]);
    assert.deepEqual(result.structuredContent, output);
    assert.deepEqual(JSON.parse(result.content[0].text), output);
  }
  const { result } = await call('get_document', { doc_id: 99 });
  assert.equal(result.isError, true);
  assert.deepEqual(JSON.parse(result.content[0].text), notFound);
  const failure = await call('get_document', { doc_id: 98 });
  assert.deepEqual(JSON.parse(failure.result.content[0].text), coreFailed);
  calls.length = 0;
  await call('get_settings', {});
  await call('list_project_files', { project_id: 3, limit: 201 });
  assert.deepEqual(calls, []);
});

test('MCP exposes exactly the keeper tools with their contract hints', async (t) => {
  const rpc = await mcp(t, 'admin', async () => ({}));
  const { tools } = (await rpc('tools/list', {})).body.result;
  const marked = Object.values(admin.paths).flatMap(({ post }: any) =>
    post['x-mcp'] ? [[post.operationId, post['x-mcp']]] : [],
  );
  assert.deepEqual(
    Object.fromEntries(tools.map((tool: any) => [tool.name, tool.annotations])),
    Object.fromEntries(marked),
  );
});
