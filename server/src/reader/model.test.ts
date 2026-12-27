import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { zstdCompressSync } from 'node:zlib';
import { meaningModel } from './model.ts';

test('the model survives a cut, quitting, a silent server, damage and a server without ranges', async (t) => {
  const model = randomBytes(300_000);
  const packed = zstdCompressSync(model);
  const file = {
    name: 'model-1.onnx.zst',
    size: packed.length,
    sha256: createHash('sha256').update(packed).digest('hex'),
  };
  let mode = 'cut';
  const asked: (string | undefined)[] = [];
  const server = createServer((request, reply) => {
    asked.push(request.headers.range);
    assert.equal(request.url, '/v1/' + file.name);
    if (mode === 'gone') return reply.writeHead(404).end();
    const start = mode === 'whole' ? 0 : Number(/\d+/.exec(request.headers.range ?? '0'));
    const bytes = Buffer.from(packed.subarray(start));
    if (mode === 'damaged') bytes[9] ^= 1;
    reply.writeHead(start ? 206 : 200, { 'content-length': bytes.length });
    if (mode === 'cut')
      reply.write(bytes.subarray(0, 100_000), () => setTimeout(() => reply.destroy(), 100));
    else if (mode === 'silent' || mode === 'quit') reply.write(bytes.subarray(0, 50_000));
    else reply.end(bytes);
  }).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  const folder = await mkdtemp(join(tmpdir(), 'knowthings-model-'));
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await rm(folder, { recursive: true, force: true });
  });
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  let received = 0;
  let quit = new AbortController();
  function report(held: number) {
    received = held;
    if (mode === 'quit') quit.abort();
  }
  const get = () => meaningModel(folder, address, file, quit.signal, report, 300);
  const from = (i: number) => Number(/\d+/.exec(asked.at(i) ?? '0'));

  await assert.rejects(get());
  mode = 'quit';
  await assert.rejects(get(), { name: 'AbortError' });
  quit = new AbortController();
  mode = 'silent';
  await assert.rejects(get());
  mode = 'gone';
  await assert.rejects(get(), /404/);
  // Each try goes on from what is there.
  mode = 'ranges';
  const path = await get();
  assert.deepEqual(await readFile(path), model);
  assert.equal(received, file.size);
  assert.equal(asked[0], undefined);
  assert.ok(from(1) > 0 && from(2) > from(1) && from(3) > from(2) && from(4) === from(3));
  assert.deepEqual(await readdir(folder), ['model-1.onnx']);
  // It is there now.
  const before = asked.length;
  assert.equal(await get(), path);
  assert.equal(asked.length, before);

  // Quitting while it is unpacked leaves everything to go on without the server.
  await rm(path);
  await writeFile(join(folder, file.name + '.part'), packed);
  await writeFile(path + '.new', model.subarray(0, 1000));
  quit.abort();
  await assert.rejects(get(), { name: 'AbortError' });
  quit = new AbortController();
  assert.deepEqual(await readFile(await get()), model);
  assert.equal(asked.length, before);
  assert.deepEqual(await readdir(folder), ['model-1.onnx']);

  // Damage is thrown away and loaded again, once.
  await rm(path);
  mode = 'damaged';
  await assert.rejects(get(), { code: 'core_failed' });
  assert.equal(asked.length, before + 2);
  assert.deepEqual(await readdir(folder), []);

  // A saved piece is no use to a server that sends the whole file.
  mode = 'whole';
  await writeFile(join(folder, file.name + '.part'), packed.subarray(0, 1000));
  assert.deepEqual(await readFile(await get()), model);
});
