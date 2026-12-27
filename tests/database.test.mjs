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

// A made-up project with one document of two passages, one of them standing twice. No archive content.
function fill(db) {
  const passages = ['서울 도서관 설계 공모 지침\n', '제출 기한은 3월 15일이다.\n'];
  const places = [1, 2, 1];
  db.exec(`
    INSERT INTO meta VALUES ('layout_version', '2'), ('vector_dims', '8'), ('bits_block_passages', '4096');
    INSERT INTO project (project_id, folder_name, name, start_month) VALUES (11, '2401 예시 도서관', '예시 도서관', '2024-01');
    INSERT INTO project_alias VALUES ('예시도서관', '예시 도서관', 11, 'folder');
    INSERT INTO file VALUES (101, 11, '2401 예시 도서관/지침.hwp', '2401 예시 도서관', '지침.hwp', 'hwp', 2048,
      '2024-01-10T09:00:00+09:00', 'read', NULL, '2024-01-10', 'day');
    INSERT INTO file VALUES (102, 11, '2401 예시 도서관/현장.jpg', '2401 예시 도서관', '현장.jpg', 'jpg', 900000,
      '2024-02-01T09:00:00+09:00', 'not_read', 'photograph', NULL, NULL);
  `);
  const text = places.map((id) => passages[id - 1]).join('');
  db.prepare(`INSERT INTO document_text VALUES (1, ?, ?)`).run(text.length, Buffer.byteLength(text));
  db.exec(`INSERT INTO document VALUES (101, 101, NULL, 11, '2024-01-10', 'day', 'hwp', 1, 1, 101, NULL)`);
  passages.forEach((passage, i) => {
    db.prepare(`INSERT INTO passage VALUES (?, ?)`).run(i + 1, passage);
    db.prepare(`INSERT INTO passage_vector VALUES (?, ?)`).run(i + 1, new Uint8Array(8).fill(i + 1));
  });
  let start = 0;
  for (const id of places) {
    db.prepare(`INSERT INTO passage_place VALUES (1, ?, ?)`).run(start, id);
    start += Buffer.byteLength(passages[id - 1]);
  }
  // Terms as the analyzer would write them, bigrams beside; one term carries punctuation.
  db.exec(`
    INSERT INTO passage_index (rowid, body, body_bigrams) VALUES
      (1, '서울 도서관 설계 공모 지침', '서울 도서 서관 설계 공모 지침'),
      (2, '제출 기한 3월 15일 c++', '제출 기한 15 5일');
    INSERT INTO document_index (rowid, file_name, folder_path, first_line) VALUES
      (101, '지침', '2401 예시 도서관', '서울 도서관 설계 공모 지침');
    INSERT INTO card (card_id, project_id, field, text) VALUES (1, 11, '용도', '도서관');
    INSERT INTO card_source VALUES (1, 101);
  `);
  db.prepare(`INSERT INTO passage_bits VALUES (1, ?)`).run(new Uint8Array(2));
}

test('the layout loads with FTS5 and names its version in meta', () => {
  const db = open();
  fill(db);
  assert.equal(db.prepare(`SELECT value FROM meta WHERE key = 'layout_version'`).get().value, '2');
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

test('a document is the passages of its places in order, and a quote is found by byte offset', () => {
  const db = open();
  fill(db);
  const rows = db.prepare(
    `SELECT start_byte, passage_id, text FROM document JOIN passage_place USING (text_id) JOIN passage USING (passage_id)
     WHERE doc_id = 101 ORDER BY start_byte`).all();
  assert.deepEqual(rows.map((r) => r.passage_id), [1, 2, 1], 'a repeated passage keeps every place');
  let next = 0;
  for (const r of rows) {
    assert.equal(r.start_byte, next);
    next += Buffer.byteLength(r.text);
  }
  const { byte_count } = db.prepare(`SELECT byte_count FROM document JOIN document_text USING (text_id) WHERE doc_id = 101`).get();
  assert.equal(next, byte_count);
  const at = Buffer.from(rows.map((r) => r.text).join('')).indexOf(Buffer.from('3월 15일'));
  assert.ok(at > rows[1].start_byte && at < rows[2].start_byte);
});

test('a passage leads to its documents by index', () => {
  const db = open();
  fill(db);
  const query = `SELECT DISTINCT doc_id FROM passage_place JOIN document USING (text_id) WHERE passage_id = 1`;
  assert.deepEqual(db.prepare(query).all().map((d) => d.doc_id), [101]);
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${query}`).all().map((p) => p.detail).join(' ');
  assert.match(plan, /passage_place_by_passage/);
  assert.match(plan, /document_by_text/);
});

test('constraints hold: file state and reason, document parts, foreign keys', () => {
  const db = open();
  fill(db);
  assert.throws(() => db.exec(`INSERT INTO file VALUES (103, 11, 'a/b.dwg', 'a', 'b.dwg', 'dwg', 1,
    '2024-01-01T00:00:00+09:00', 'not_read', NULL, NULL, NULL)`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO file VALUES (103, 11, 'a/b.dwg', 'a', 'b.dwg', 'dwg', 1,
    '2024-01-01T00:00:00+09:00', 'not_read', 'drawing', NULL, NULL)`), /CHECK/);
  assert.throws(() => db.exec(`INSERT INTO document VALUES (999, 101, NULL, 11, NULL, NULL, 'hwp', 1, 1, 999, NULL)`), /CHECK/);
  db.exec(`INSERT INTO document VALUES (999, 101, '첨부 1', 11, NULL, NULL, 'attachment', NULL, 1, 999, NULL)`);
  assert.throws(() => db.exec(`INSERT INTO passage_place VALUES (1, 999, 12345)`), /FOREIGN KEY/);
  assert.throws(() => db.exec(`DELETE FROM passage WHERE passage_id = 1`), /FOREIGN KEY/, 'a passage with a place stays');
});
