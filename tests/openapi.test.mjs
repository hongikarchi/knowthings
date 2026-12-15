// Checks contracts/reader.openapi.json and contracts/admin.openapi.json against docs/SPEC.md "API and MCP tools":
// every tool of SPEC is an operation of its program, hints are set, ports match, and every $ref
// resolves. Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const files = { 'reader.openapi.json': read('../contracts/reader.openapi.json'), 'admin.openapi.json': read('../contracts/admin.openapi.json') };
const spec = readFileSync(new URL('../docs/SPEC.md', import.meta.url), 'utf8');
const section = spec.slice(spec.indexOf('## API and MCP tools'), spec.indexOf('## Conversations'));

// The first-column names of the tool table that follows `heading:` in SPEC.
function specTools(heading) {
  const rest = section.slice(section.indexOf(`${heading}:`));
  const table = rest.slice(0, rest.indexOf('\n\n', rest.indexOf('|')));
  return [...table.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);
}

function operations(doc) {
  return Object.entries(doc.paths).map(([path, item]) => ({ path, ...item.post }));
}

const programs = [
  { file: 'reader.openapi.json', heading: 'Reader', server: 'knowthings', row: 'Reader' },
  { file: 'admin.openapi.json', heading: "Keeper's program", server: 'knowthings-admin', row: "Keeper's program" },
];

for (const p of programs) {
  const doc = files[p.file];

  test(`${p.file}: one MCP tool per SPEC tool, named as the operation`, () => {
    const tools = operations(doc).filter((o) => o['x-mcp']).map((o) => o.operationId).sort();
    assert.deepEqual(tools, specTools(p.heading).sort());
    for (const o of operations(doc)) assert.equal(o.path, `/api/${o.operationId}`);
  });

  test(`${p.file}: port and MCP server name as in SPEC`, () => {
    const row = section.match(new RegExp(`^\\| ${p.row} \\| (\\d+) \\| \`([a-z-]+)\` \\|`, 'm'));
    assert.ok(row, `SPEC has a port row for ${p.row}`);
    assert.equal(doc.servers[0].url, `http://127.0.0.1:${row[1]}`);
    assert.equal(doc.info['x-mcp-server'], row[2]);
  });

  test(`${p.file}: every tool says whether it only reads`, () => {
    for (const o of operations(doc).filter((x) => x['x-mcp'])) {
      const { readOnlyHint, destructiveHint } = o['x-mcp'];
      assert.equal(typeof readOnlyHint, 'boolean', o.operationId);
      assert.equal(destructiveHint, !readOnlyHint, o.operationId);
      if (p.file === 'reader.openapi.json') assert.equal(readOnlyHint, true, 'every reader tool only reads');
    }
  });
}

test('every $ref resolves', () => {
  const resolve = (from, ref) => {
    const [file, pointer = ''] = ref.split('#');
    let node = files[file || from];
    assert.ok(node, `${from}: unknown file in ${ref}`);
    for (const key of pointer.split('/').slice(1)) {
      node = node?.[key.replaceAll('~1', '/').replaceAll('~0', '~')];
      assert.ok(node !== undefined, `${from}: ${ref} does not resolve`);
    }
  };
  const walk = (from, node) => {
    if (Array.isArray(node)) node.forEach((n) => walk(from, n));
    else if (node && typeof node === 'object') {
      if (typeof node.$ref === 'string') resolve(from, node.$ref);
      Object.values(node).forEach((n) => walk(from, n));
    }
  };
  for (const [name, doc] of Object.entries(files)) walk(name, doc);
});
