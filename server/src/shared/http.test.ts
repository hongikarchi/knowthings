import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { text } from 'node:stream/consumers';
import { once } from 'node:events';
import { http } from './http.ts';
import { admin, reader } from './contracts.ts';

test('only the local origin, valid payloads, and known routes reach handlers', async (t) => {
  const server = http('reader', '.', async (op, input, progress) => {
    if (op === 'create_answer') {
      progress({ step: 'search' });
      throw { code: 'stopped', message: '중지' };
    }
    return {};
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;
  const origin = reader.servers[0].url;
  async function post(op: string, input: unknown, from?: string) {
    const req = request('http://127.0.0.1:' + port + '/api/' + op, {
      method: 'POST',
      headers: {
        Host: new URL(origin).host,
        'Content-Type': 'application/json',
        ...(from ? { Origin: from } : {}),
      },
    });
    req.end(JSON.stringify(input));
    const [res] = await once(req, 'response');
    return { status: res.statusCode, body: await text(res) };
  }
  assert.equal((await post('get_settings', {}, 'https://other.example')).status, 403);
  assert.equal((await post('get_settings', {})).status, 200);
  assert.equal((await post('open_file', { doc_id: 1, path: 'wrong', what: 'file' })).status, 400);
  assert.equal((await post('open_database', {})).status, 404);
  const { body } = await post('create_answer', { question: '비?', request_id: 'a' }, origin);
  assert.deepEqual(
    body
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
    [{ progress: { step: 'search' } }, { error: { code: 'stopped', message: '중지' } }],
  );
});

test('a page of either program runs its own scripts and stands in a window of its own', async (t) => {
  for (const [api, doc] of [
    ['reader', reader],
    ['admin', admin],
  ] as const) {
    const server = http(api, '.', async () => ({})).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
      server.close();
    });
    const { port } = server.address() as { port: number };
    const { host } = new URL(doc.servers[0].url);
    const req = request({ port, host: '127.0.0.1', headers: { Host: host } }).end();
    const [res] = await once(req, 'response');
    res.resume();
    assert.deepEqual(res.headers['content-security-policy']?.split('; '), [
      "script-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ]);
  }
});
