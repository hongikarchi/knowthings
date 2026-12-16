// Checks made-up entries against contracts/question-log.schema.json. No dependency: a small
// validator covers the JSON Schema keywords the contracts use. Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(`../contracts/${name}`, import.meta.url), 'utf8'));
const files = {
  'question-log.schema.json': read('question-log.schema.json'),
  'reader.openapi.json': read('reader.openapi.json'),
};

function resolve(file, ref) {
  const [target, pointer = ''] = ref.split('#');
  const name = target || file;
  let node = files[name];
  for (const key of pointer.split('/').slice(1)) node = node[key];
  return [name, node];
}

const typeOk = (t, v) =>
  t === 'null' ? v === null
  : t === 'integer' ? Number.isInteger(v)
  : t === 'array' ? Array.isArray(v)
  : t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v)
  : typeof v === t;

// Returns the errors of value v against schema s (read from `file`), as strings.
function check(file, s, v, at = '$') {
  if (s.$ref) {
    const [f, target] = resolve(file, s.$ref);
    const errors = check(f, target, v, at);
    if (errors.length) return errors;
  }
  const errors = [];
  const fail = (why) => errors.push(`${at}: ${why}`);
  if (s.type && ![s.type].flat().some((t) => typeOk(t, v))) return [`${at}: not ${s.type}`];
  if ('const' in s && v !== s.const) fail(`not ${s.const}`);
  if (s.enum && !s.enum.includes(v)) fail(`not one of ${s.enum}`);
  if (typeof v === 'string') {
    if (s.minLength && v.length < s.minLength) fail('too short');
    if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) fail(`does not match ${s.pattern}`);
  }
  if (typeof v === 'number') {
    if ('minimum' in s && v < s.minimum) fail('too small');
    if ('maximum' in s && v > s.maximum) fail('too large');
  }
  if (Array.isArray(v)) {
    if ('maxItems' in s && v.length > s.maxItems) fail('too many items');
    if (s.items) v.forEach((x, i) => errors.push(...check(file, s.items, x, `${at}[${i}]`)));
  }
  if (typeOk('object', v)) {
    for (const k of s.required ?? []) if (!(k in v)) fail(`missing ${k}`);
    for (const [k, x] of Object.entries(v)) {
      if (s.properties?.[k]) errors.push(...check(file, s.properties[k], x, `${at}.${k}`));
      else if (s.additionalProperties === false) fail(`unexpected ${k}`);
    }
  }
  for (const sub of s.allOf ?? []) errors.push(...check(file, sub, v, at));
  if (s.oneOf) {
    const passing = s.oneOf.filter((sub) => check(file, sub, v, at).length === 0).length;
    if (passing !== 1) fail(`matches ${passing} of oneOf`);
  }
  return errors;
}

const schema = files['question-log.schema.json'];
const validate = (entry) => check('question-log.schema.json', schema, entry);

const written = { at: '2026-12-16T10:15:00+09:00', person: 'staff-a', pc: 'office-pc-3' };
const question = {
  kind: 'question', ...written,
  question_id: 'office-pc-3-20261216101500-1', conversation_id: 'office-pc-3-20261216101500-1',
  question: '예시 도서관 공모 제출 기한이 언제였지?',
  database_version: '2026-12-16', read_up_to: '2026-12-15', status: 'answered', ai_program: 'claude',
  sentences: [{
    text: '제출 기한은 3월 15일이었습니다.', checked: true,
    citations: [{ source: 1, quote: { text: '제출 기한은 3월 15일이다.', start_byte: 37 } }],
  }],
  sources: [{
    number: 1, doc_id: 101, file_id: 101, part: null, project: { project_id: 11, name: '예시 도서관' },
    path: '2401 예시 도서관/지침.hwp', file_name: '지침.hwp', kind: 'hwp', date: '2024-01-10', date_precision: 'day',
  }],
};
const rating = { kind: 'rating', ...written, question_id: question.question_id, rating: 'bad' };
const resolution = { kind: 'resolution', ...written, person: 'keeper', pc: 'keeper-pc', question_id: question.question_id, doc_id: null };

test('made-up entries of each kind are valid', () => {
  for (const entry of [question, rating, resolution, { ...resolution, doc_id: 101 }]) {
    assert.deepEqual(validate(entry), [], entry.kind);
  }
  // As the file holds them: one JSON entry per line.
  const lines = [question, rating].map((e) => JSON.stringify(e)).join('\n').split('\n');
  for (const line of lines) assert.deepEqual(validate(JSON.parse(line)), []);
});

test('entries that break the contract are refused', () => {
  const bad = [
    { ...rating, rating: 'okay' },
    { ...rating, kind: 'note' },
    { ...question, sources: Array(11).fill(question.sources[0]) },
    { ...question, status: 'maybe' },
    { ...resolution, doc_id: 0 },
    (({ pc, ...rest }) => rest)(rating),
    { ...question, question: '' },
  ];
  for (const entry of bad) assert.notDeepEqual(validate(entry), [], JSON.stringify(entry).slice(0, 80));
});
