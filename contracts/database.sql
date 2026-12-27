-- knowthings database layout, version 2.
--
-- The contract between the two programs (docs/SPEC.md, "The database"; ADR-004, ADR-005,
-- ADR-019).
-- The builder (core `ingest`, in the keeper's program) runs this file on an empty database and
-- writes every row. The reader (core `search`) opens the published file read-only and never
-- writes to it. A change to this file that a reader of the last version cannot read raises
-- `layout_version` in `meta`; the reader refuses a version it does not know.
--
-- Conventions:
-- - Ids that leave the database (file_id, doc_id, project_id) are stable across builds and lie
--   between 1 and 2^53 - 1, so JSON carries them as plain numbers. passage_id and text_id are not
--   stable: any build may renumber them, and they are never kept outside one database version.
-- - Dates are ISO 8601 text. `date` is a full day (YYYY-MM-DD); `date_precision` says how much of
--   it is known ('day', 'month', 'year'; the rest is filled with 01). NULL when no date is known.
-- - Archive paths start with the share name, never a server or drive letter.
--   Each program supplies the server of the reachable publication folder at open time.
-- - Text is UTF-8. Byte offsets count bytes of a document's text (see `passage_place`).
-- - Search settings (list sizes, budgets, weights) are not part of the layout; they live in the
--   reader (ADR-007).
--
-- The token text the word indexes were fed is the builder's working data and is not shipped.

-- 16 KB pages keep more passages and vectors per page: 12% smaller than 4 KB pages, and faster to
-- read. Only an empty database can take the setting (ADR-019).
PRAGMA page_size = 16384;

-- A fact about this build. One row per key; every key below is written by the builder.
CREATE TABLE meta (
  key   TEXT PRIMARY KEY NOT NULL CHECK (key IN (
    'layout_version',          -- '2': the version of this file
    'built_at',                -- when the build finished, ISO 8601 date and time with offset
    'read_up_to',              -- the date up to which the archive was read (YYYY-MM-DD)
    'archive_root',            -- legacy metadata, never used to locate originals
    'analyzer_name',           -- 'kiwi'
    'analyzer_version',        -- the analyzer library's version, e.g. '0.26.0'
    'analyzer_settings',       -- its fixed settings (ADR-008), as JSON
    'model_name',              -- the meaning model, e.g. 'bge-m3'
    'model_version',           -- the model file's version or hash
    'vector_dims',             -- dimensions of a meaning vector, e.g. '1024'
    'vector_bytes_method',     -- how a vector was cut to one signed byte per dimension, as JSON
    'vector_bits_method',      -- how a vector was cut to one bit per dimension, as JSON
    'bits_block_passages',     -- passages per row of `passage_bits`, e.g. '4096'
    'count_projects',
    'count_files',
    'count_files_read',
    'count_documents',
    'count_passages'           -- distinct passages
  )),
  value TEXT NOT NULL
) WITHOUT ROWID;

-- A project of the archive: one project folder.
CREATE TABLE project (
  project_id   INTEGER PRIMARY KEY,           -- stable hash of the folder's path
  folder_name  TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  start_month  TEXT,                          -- YYYY-MM
  period       TEXT,                          -- as written
  use          TEXT,                          -- what the building is for, as written
  size         TEXT,                          -- as written, e.g. a floor area
  client_kind  TEXT                           -- kind of client, as written
);

-- A name the office uses for a project. Read by step 2 of the search (ADR-005), in code.
CREATE TABLE project_alias (
  alias         TEXT NOT NULL,                -- normalized: lower case, no spaces or punctuation
  alias_written TEXT NOT NULL,                -- as found
  project_id    INTEGER NOT NULL REFERENCES project,
  source        TEXT NOT NULL,                -- where it was found, e.g. 'folder', 'name', 'card'
  PRIMARY KEY (alias, project_id)
) WITHOUT ROWID;
CREATE INDEX project_alias_by_project ON project_alias (project_id);

-- One basic fact of a project (step 7 of the search).
CREATE TABLE card (
  card_id    INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES project,
  field      TEXT NOT NULL,                   -- what the fact is about
  text       TEXT NOT NULL,
  UNIQUE (project_id, field)
);

-- The documents a card rests on.
CREATE TABLE card_source (
  card_id INTEGER NOT NULL REFERENCES card,
  doc_id  INTEGER NOT NULL REFERENCES document,
  PRIMARY KEY (card_id, doc_id)
) WITHOUT ROWID;

-- Every file of the archive, read or not, and the shared budget and schedule spreadsheet.
-- macOS resource forks (`.AppleDouble`, `__MACOSX`, `._*`) and Office lock files (`~$*`) are
-- skipped by path and have no row.
CREATE TABLE file (
  file_id        INTEGER PRIMARY KEY,         -- stable hash of `path`
  project_id     INTEGER REFERENCES project,  -- NULL outside any project folder
  path           TEXT NOT NULL UNIQUE,        -- share/folder/file, '/' between folders
  folder         TEXT NOT NULL,               -- `path` without the file name, including the share
  name           TEXT NOT NULL,               -- file name with its extension
  extension      TEXT NOT NULL,               -- lower case, without the dot; '' when none
  size_bytes     INTEGER NOT NULL,
  modified_at    TEXT NOT NULL,               -- the file system's time, ISO 8601 with offset
  state          TEXT NOT NULL CHECK (state IN ('read', 'not_read')),
  reason         TEXT CHECK (reason IN (
    'model', 'photograph', 'render', 'duplicate', 'too_large', 'error', 'no_reader', 'empty'
  )),
  date           TEXT,
  date_precision TEXT CHECK (date_precision IN ('day', 'month', 'year')),
  CHECK ((state = 'read') = (reason IS NULL)),
  CHECK ((date IS NULL) = (date_precision IS NULL))
);
CREATE INDEX file_by_project ON file (project_id, state);

-- A read file for which the extractor returned only part of the text.
CREATE TABLE partial_file (
  file_id INTEGER PRIMARY KEY REFERENCES file ON UPDATE CASCADE ON DELETE CASCADE
);

-- A distinct whole text. Documents with exactly the same text share one row and its places.
CREATE TABLE document_text (
  text_id    INTEGER PRIMARY KEY,
  char_count INTEGER NOT NULL,
  byte_count INTEGER NOT NULL                 -- its length in bytes
);

-- A text that was read, where it was found: a whole file, or one part of it (a sheet of the shared
-- spreadsheet, an attachment of a mail). A whole file's doc_id is its file_id; a part's doc_id is a
-- stable hash of the file's path and the part's name.
CREATE TABLE document (
  doc_id         INTEGER PRIMARY KEY,
  file_id        INTEGER NOT NULL REFERENCES file,
  part           TEXT,                        -- NULL for the whole file; else the sheet or attachment name
  project_id     INTEGER REFERENCES project,
  date           TEXT,
  date_precision TEXT CHECK (date_precision IN ('day', 'month', 'year')),
  kind           TEXT NOT NULL,               -- how it was read: the extension, 'sheet', 'attachment'
  pages          INTEGER,                     -- NULL when the format has no pages
  text_id        INTEGER NOT NULL REFERENCES document_text,
  copy_group     INTEGER NOT NULL,            -- the smallest doc_id with the same words, spacing apart; ranked once
  version_group  INTEGER,                     -- same project and file-name skeleton; NULL when alone
  UNIQUE (file_id, part),
  CHECK ((part IS NULL) = (doc_id = file_id)),
  CHECK ((date IS NULL) = (date_precision IS NULL))
);
CREATE INDEX document_by_project_date ON document (project_id, date);
CREATE INDEX document_by_text ON document (text_id);
CREATE INDEX document_by_copy_group ON document (copy_group);
CREATE INDEX document_by_version_group ON document (version_group) WHERE version_group IS NOT NULL;

-- A distinct passage: a cut of one or more texts, as extracted, to the byte. Quotes are checked
-- against it. It is stored, indexed and embedded once, however many places hold it.
-- passage_id runs from 1 in the order of `passage_bits`; ids freed by removed passages are gaps.
CREATE TABLE passage (
  passage_id INTEGER PRIMARY KEY,
  text       TEXT NOT NULL CHECK (text <> '')
);

-- Where a passage stands in a text. A text is its places' passages in order with nothing between:
-- the first starts at byte 0 and each next one at the end of the one before. The files, projects
-- and dates of a passage are those of the documents of its texts.
CREATE TABLE passage_place (
  text_id    INTEGER NOT NULL REFERENCES document_text,
  start_byte INTEGER NOT NULL CHECK (start_byte >= 0),
  passage_id INTEGER NOT NULL REFERENCES passage,
  PRIMARY KEY (text_id, start_byte)
) WITHOUT ROWID;
CREATE INDEX passage_place_by_passage ON passage_place (passage_id);

-- Word indexes (FTS5), contentless with deletes: a row is removed by its id alone.
-- The builder writes space-separated terms from the analyzer (ADR-005 step 1) into each column;
-- the tokenizer only splits them on spaces and changes nothing. The reader reads each term's
-- places through `fts5vocab` and the row lengths from `*_docsize`, and scores them itself.
-- Words of a document outside its text; the text's words are those of its passages.
-- Row id = doc_id.
CREATE VIRTUAL TABLE document_index USING fts5 (
  file_name, folder_path, first_line,
  content = '', contentless_delete = 1,
  tokenize = "unicode61 remove_diacritics 0 categories 'L* M* N* P* S* Co Cn Cs'"
);

-- Row id = passage_id.
CREATE VIRTUAL TABLE passage_index USING fts5 (
  body, body_bigrams,
  content = '', contentless_delete = 1,
  tokenize = "unicode61 remove_diacritics 0 categories 'L* M* N* P* S* Co Cn Cs'"
);

-- The meaning vector of a passage: one signed byte per dimension (`vector_bytes_method`).
CREATE TABLE passage_vector (
  passage_id INTEGER PRIMARY KEY REFERENCES passage,
  vector     BLOB NOT NULL
);

-- The same vectors as bits, one bit per dimension (`vector_bits_method`), in blocks the reader
-- loads once at start. Row k holds passages first_passage_id .. first_passage_id + n - 1, where n
-- is `bits_block_passages` (fewer in the last block), each `vector_dims` / 8 bytes, in id order.
-- A gap in passage_id holds zero bytes and is skipped by the reader.
CREATE TABLE passage_bits (
  first_passage_id INTEGER PRIMARY KEY,
  bits             BLOB NOT NULL
);
