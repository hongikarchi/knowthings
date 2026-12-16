import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, fromJsonSchema, McpServer } from '@modelcontextprotocol/server';
import { coreFailed, reader, validError } from './contracts.ts';
import type { Handler } from './http.ts';

// Each tool schema travels alone. Resolve references in the file that owns them.
function expand(doc: typeof reader, value: any): any {
  if (Array.isArray(value)) return value.map((item) => expand(doc, item));
  if (!value || typeof value !== 'object') return value;
  if (value.$ref) {
    const { $ref, ...fields } = value;
    const [file, pointer] = $ref.split('#/');
    const source = file === 'reader.openapi.json' ? reader : doc;
    const target = pointer.split('/').reduce((node: any, key: string) => node[key], source);
    return { ...expand(source, target), ...fields };
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expand(doc, v)]));
}

export function mcp(doc: typeof reader, handle: Handler) {
  const body = (part: any) => fromJsonSchema(expand(doc, part.content['application/json'].schema));
  const tools = Object.keys(doc.paths).flatMap((path) => {
    const op = doc.paths[path].post;
    if (!op['x-mcp']) return [];
    return [
      {
        name: op.operationId,
        description: op.summary,
        annotations: op['x-mcp'],
        inputSchema: body(op.requestBody),
        outputSchema: body(op.responses[200]),
      },
    ];
  });
  const content = (value: unknown) => [{ type: 'text' as const, text: JSON.stringify(value) }];
  return toNodeHandler(
    createMcpHandler(() => {
      const server = new McpServer({ name: doc.info['x-mcp-server'], version: doc.info.version });
      for (const { name, ...config } of tools) {
        server.registerTool(name, config, async (input) => {
          try {
            const result = (await handle(name, input, () => {})) as Record<string, unknown>;
            return { structuredContent: result, content: content(result) };
          } catch (error) {
            return { isError: true, content: content(validError(error) ? error : coreFailed) };
          }
        });
      }
      return server;
    }),
  );
}
