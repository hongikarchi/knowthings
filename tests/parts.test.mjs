// Checks the contracts of the packed parts: the pointer and the head of contracts/parts.schema.json, and
// that contracts/catalogue.sql loads. The bytes of contracts/parts.md are tested in core/parts, which
// writes them. Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { check, files } from './schema.mjs';

const name = 'parts.schema.json';
const schema = files[name];
const errors = (value, s = schema) => check(name, s, value);

test('the pointer names a version and a model, and no path', () => {
  const model = { name: 'model-1.onnx', size: 5, sha256: 'a'.repeat(64) };
  const pointer = { version: 'v1', sha256: 'b'.repeat(64), model };
  assert.deepEqual(errors(pointer), []);
  for (const version of ['', '../v1', 'a/b', '.v1']) assert.notDeepEqual(errors({ ...pointer, version }), []);
  assert.notDeepEqual(errors({ ...pointer, sha256: 'b' }), []);
  assert.notDeepEqual(errors({ ...pointer, model: { ...model, size: 0 } }), []);
});

test('the head of a version may name parts and fields of later readers', () => {
  const part = { name: 'first', form: 1, required: true, kept: true, packing: 'zstd', block: 262144, bytes: 9, blocks: 1 };
  const head = {
    built_at: '2024-01-01T00:00:00+00:00', read_up_to: '2024-01-01', archive_root: '', vectors: 'v',
    analyzer: { version: '1', settings: '{}' }, passages: 2, texts: 1, documents: 1,
    parts: [{ ...part, sections: [{ name: 'words', block: 0, bytes: 9 }] }, { ...part, name: 'later', required: false, new: 1 }],
  };
  const { Head } = schema.$defs;
  assert.deepEqual(errors(head, Head), []);
  assert.notDeepEqual(errors({ ...head, parts: [{ ...part, packing: 'gzip' }] }, Head), []);
});

test('the tables of the catalogue load, and an id leads to a row by index', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../contracts/catalogue.sql', import.meta.url), 'utf8'));
  const plan = (sql) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r) => r.detail).join(' ');
  assert.match(plan('SELECT * FROM document JOIN file USING (file) WHERE file_id = 1'), /file_by_id.*document_by_file/);
  assert.match(plan('SELECT * FROM document WHERE part_id = 1'), /document_by_part/);
  assert.match(plan('SELECT * FROM document WHERE copy_group = 1'), /document_by_copy_group/);
  assert.match(plan('SELECT * FROM document WHERE version_group = 1'), /document_by_version_group/);
});
