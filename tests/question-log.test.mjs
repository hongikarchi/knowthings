// Checks made-up entries against contracts/question-log.schema.json. No dependency: a small
// validator covers the JSON Schema keywords the contracts use. Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, files } from './schema.mjs';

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
    citations: [{ source: 1, passage: { start_byte: 30, byte_length: 72 }, quote: { text: '제출 기한은 3월 15일이다.', start_byte: 37 } }],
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
