import { createServer, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { json } from 'node:stream/consumers';
import { reader, admin, badInput, coreFailed, schema, validError } from './contracts.ts';
import type { Progress } from './core.ts';
import { mcp } from './mcp.ts';

const status: Record<string, number> = {
  bad_input: 400,
  origin_refused: 403,
  not_found: 404,
  already_rated: 409,
  not_the_asker: 409,
  request_running: 409,
  update_running: 409,
};
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

async function serve(root: string, path: string, res: ServerResponse) {
  const mime = types[extname(path)];
  if (mime && !path.includes('..') && /^\/[a-zA-Z0-9_./-]+$/.test(path)) {
    const content = await readFile(join(root, path)).catch(() => null);
    if (content) return res.writeHead(200, { 'Content-Type': mime }).end(content);
  }
  res.writeHead(404).end();
}

// The page runs only the scripts it came with and is never shown inside another page.
const policy = "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

// Inputs are validated against the operation before crossing into program code.
export type Handler = (op: string, input: any, progress: Progress) => Promise<unknown>;
export function http(
  api: 'reader' | 'admin',
  root: string,
  handle: Handler,
  diagnostics?: () => Promise<string>,
) {
  const doc = api === 'reader' ? reader : admin;
  const origin = doc.servers[0].url;
  const tools = mcp(doc, handle);
  const routes = new Map(
    Object.keys(doc.paths).map((path) => {
      const { operationId, requestBody } = doc.paths[path].post;
      const ref = requestBody.content['application/json'].schema.$ref;
      return [
        path,
        { operationId, validate: schema(ref.startsWith('#') ? api + '.openapi.json' + ref : ref) },
      ];
    }),
  );
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', policy);
    const send = (value: unknown, code = 200) =>
      res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
    const line = (value: unknown) => {
      if (res.destroyed) return;
      if (!res.headersSent)
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
      res.write(JSON.stringify(value) + '\n');
    };
    try {
      if (
        req.headers.host !== new URL(origin).host ||
        (req.headers.origin !== undefined && req.headers.origin !== origin)
      )
        throw { code: 'origin_refused', message: '알것 화면에서만 요청할 수 있습니다.' };
      const path = req.url!.split('?')[0];
      if (req.method === 'GET' && path === '/diagnostics.jsonl' && diagnostics) {
        res.setHeader('Content-Disposition', 'attachment; filename="diagnostics.jsonl"');
        return res.end(await diagnostics());
      }
      if (path === '/mcp') return await tools(req, res);
      const index = api === 'admin' ? '/keeper.html' : '/index.html';
      if (req.method === 'GET') return await serve(root, path === '/' ? index : path, res);
      const route = routes.get(path);
      if (!route || req.method !== 'POST') return res.writeHead(404).end();
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw badInput;
      const input = await json(req).catch(() => null);
      if (!route.validate(input)) throw badInput;
      const op = route.operationId;
      const result = await handle(op, input, (progress) =>
        line(progress.draft ? progress : { progress }),
      );
      if (op === 'copy_database' || op === 'create_answer') {
        line(op === 'copy_database' ? { database: result } : { answer: result });
        res.end();
      } else send(result);
    } catch (e) {
      const error = validError(e) ? (e as typeof coreFailed) : coreFailed;
      if (res.headersSent) {
        line({ error });
        res.end();
      } else send(error, status[error.code] ?? 503);
    }
  });
}
