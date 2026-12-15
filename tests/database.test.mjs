// Checks that contracts/database.sql loads in SQLite with FTS5 and that made-up rows insert and query the
// way docs/SPEC.md "The database" says. Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const layout = readFileSync(new URL('../contracts/database.sql', import.meta.url), 'utf8');

function open() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(layout);
  return db;
}

// A made-up project with one document of two passages. No archive content.
function fill(db) {
  const passages = ['서울 도서관 설계 공모 지침\n', '제출 기한은 3월 15일이다.\n'];
  db.exec(`
    INSERT INTO meta VALUES ('layout_version', '1'), ('vector_dims', '8'), ('bits_block_passages', '4096');
    INSERT INTO project (project_id, folder_name, name, start_month) VALUES (11, '2401 예시 도서관', '예시 도서관', '2024-01');
    INSERT INTO project_alias VALUES ('예시도서관', '예시 도서관', 11, 'folder');
    INSERT INTO file VALUES (101, 11, '2401 예시 도서관/지침.hwp', '2401 예시 도서관', '지침.hwp', 'hwp', 2048,
      '2024-01-10T09:00:00+09:00', 'read', NULL, '2024-01-10', 'day');
    INSERT INTO file VALUES (102, 11, '2401 예시 도서관/현장.jpg', '2401 예시 도서관', '현장.jpg', 'jpg', 900000,
      '2024-02-01T09:00:00+09:00', 'not_read', 'photograph', NULL, NULL);
  `);
  const bytes = passages.map((p) => Buffer.byteLength(p));
  db.prepare(`INSERT INTO document VALUES (101, 101, NULL, 11, '2024-01-10', 'day', 'hwp', 1, ?, ?, 101, NULL)`)
    .run(passages.join('').length, bytes[0] + bytes[1]);
  let start = 0;
  passages.forEach((text, i) => {
    const id = i + 1;
    db.prepare(`INSERT INTO passage VALUES (?, 101, 11, '2024-01-10', ?, ?)`).run(id, start, bytes[i]);
    db.prepare(`INSERT INTO passage_text VALUES (?, ?)`).run(id, text);
    db.prepare(`INSERT INTO passage_vector VALUES (?, ?)`).run(id, new Uint8Array(8).fill(i + 1));
    start += bytes[i];
  });
  // Terms as the analyzer would write them, bigrams beside; one term carries punctuation.
  db.exec(`
    INSERT INTO passage_index (rowid, body, body_bigrams) VALUES
      (1, '서울 도서관 설계 공모 지침', '서울 도서 서관 설계 공모 지침'),
      (2, '제출 기한 3월 15일 c++', '제출 기한 15 5일');
    INSERT INTO document_index (rowid, file_name, folder_path, first_line, body, body_bigrams) VALUES
      (101, '지침', '2401 예시 도서관', '서울 도서관 설계 공모 지침', '서울 도서관 설계 공모 지침 제출 기한', '서울 도서 서관');
    INSERT INTO card (card_id, project_id, field, text) VALUES (1, 11, '용도', '도서관');
    INSERT INTO card_source VALUES (1, 101);
  `);
  db.prepare(`INSERT INTO passage_bits VALUES (1, ?)`).run(new Uint8Array(2));
}

test('the layout loads with FTS5 and names its version in meta', () => {
  const db = open();
  fill(db);
  assert.equal(db.prepare(`SELECT value FROM meta WHERE key = 'layout_version'`).get().value, '1');
  assert.throws(() => db.exec(`INSERT INTO meta VALUES ('unlisted', 'x')`), /CHECK/);
});

test('word indexes find terms, rank with weights, and delete by id alone', () => {
  const db = open();
  fill(db);
  const hits = db.prepare(
    `SELECT rowid, bm25(passage_index, 1.0, 0.5) AS score FROM passage_index
     WHERE passage_index MATCH '"기한" OR "c++"' ORDER BY score`).all();
  assert.deepEqual(hits.map((h) => h.rowid), [2]);
  const kept = db.prepare(`SELECT rowid FROM passage_index WHERE passage_index MATCH '"c++"'`).all();
  assert.deepEqual(kept.map((h) => h.rowid), [2], 'a term with punctuation stays one term');
  const docs = db.prepare(
    `SELECT rowid FROM document_index WHERE document_index MATCH '{file_name}: "지침"'`).all();
  assert.deepEqual(docs.map((d) => d.rowid), [101]);
  db.exec(`DELETE FROM passage_index WHERE rowid = 2`);
  assert.equal(db.prepare(`SELECT count(*) AS n FROM passage_index WHERE passage_index MATCH '"기한"'`).get().n, 0);
});

test('a document is its passages in order, and a quote is found by byte offset', () => {
  const db = open();
  fill(db);
  const rows = db.prepare(
    `SELECT p.start_byte, p.byte_length, t.text FROM passage p JOIN passage_text t USING (passage_id)
     WHERE p.doc_id = 101 ORDER BY p.start_byte`).all();
  let next = 0;
  for (const r of rows) {
    assert.equal(r.start_byte, next);
    assert.equal(Buffer.byteLength(r.text), r.byte_length);
    next += r.byte_length;
  }
  const doc = db.prepare(`SELECT byte_count FROM document WHERE doc_id = 101`).get();
  assert.equal(next, doc.byte_count);
  const text = Buffer.from(rows.map((r) => r.text).join(''));
  assert.equal(text.indexOf(Buffer.from('3월 15일')) > rows[1].start_byte, true);
});

test('filters on project and date use their indexes', () => {
  const db = open();
  fill(db);
  const plan = db.prepare(
    `EXPLAIN QUERY PLAN SELECT passage_id FROM passage WHERE project_id = 11`).all();
  assert.match(plan.map((p) => p.detail).join(' '), /passage_by_project/);
  const byYear = db.prepare(
    `SELECT count(*) AS n FROM passage WHERE date BETWEEN '2024-01-01' AND '2024-12-31'`).get();
  assert.equal(byYear.n, 2);
});

test('constraints hold: file state and reason, document parts, foreign keys', () => {
  const db = open();
  fill(db);
  assert.throws(() => db.exec(`INSERT INTO file VALUES (103, 11, 'a/b.dwg', 'a', 'b.dwg', 'dwg', 1,
    '2024-01-01T00:00:00+09:00', 'not_read', NULL, NULL, NULL)`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO file VALUES (103, 11, 'a/b.dwg', 'a', 'b.dwg', 'dwg', 1,
    '2024-01-01T00:00:00+09:00', 'not_read', 'drawing', NULL, NULL)`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO document VALUES (999, 101, NULL, 11, NULL, NULL, 'hwp', 1, 1, 1, 999, NULL)`), /CHECK/);
  db.exec(`INSERT INTO document VALUES (999, 101, '첨부 1', 11, NULL, NULL, 'attachment', NULL, 1, 1, 999, NULL)`);
  assert.throws(() => db.exec(`INSERT INTO passage VALUES (9, 12345, 11, NULL, 0, 1)`), /FOREIGN KEY/);
});
