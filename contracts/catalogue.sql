-- The catalogue of the packed parts, form 1 (contracts/parts.md): projects, files and documents for
-- the reader's tools and screens. The publisher in core `parts` fills it from the working database
-- (database.sql, whose columns of the same name mean the same); the reader only reads it.
--
-- Rows are numbered in the order in which they came, so that an update adds at the end and changes
-- few pages. The ids that leave the reader stand in columns of their own.
-- A document has the project and the date of its file; the publisher refuses a database where not.

PRAGMA page_size = 4096;

CREATE TABLE project (
  project     INTEGER PRIMARY KEY,            -- from 1, as in the section `documents`
  project_id  INTEGER NOT NULL UNIQUE,
  folder_name TEXT NOT NULL,
  name        TEXT NOT NULL,
  start_month TEXT,
  period      TEXT,
  use         TEXT,
  size        TEXT,
  client_kind TEXT
);

CREATE TABLE project_alias (
  project       INTEGER NOT NULL REFERENCES project,
  alias_written TEXT NOT NULL,
  source        TEXT NOT NULL,
  PRIMARY KEY (project, alias_written, source)
) WITHOUT ROWID;

CREATE TABLE card (
  project INTEGER NOT NULL REFERENCES project,
  field   TEXT NOT NULL,
  card_id INTEGER NOT NULL,                   -- the order of the facts
  text    TEXT NOT NULL,
  PRIMARY KEY (project, field)
) WITHOUT ROWID;

CREATE TABLE card_source (
  project  INTEGER NOT NULL,
  field    TEXT NOT NULL,
  document INTEGER NOT NULL REFERENCES document,
  PRIMARY KEY (project, field, document)
) WITHOUT ROWID;

CREATE TABLE folder (
  folder INTEGER PRIMARY KEY,
  path   TEXT NOT NULL UNIQUE                 -- including the share
);

-- Files that were read.
CREATE TABLE file (
  file           INTEGER PRIMARY KEY,
  file_id        INTEGER NOT NULL,
  project        INTEGER REFERENCES project,
  folder         INTEGER NOT NULL REFERENCES folder,
  name           TEXT NOT NULL,
  size_bytes     INTEGER NOT NULL,
  modified_at    INTEGER NOT NULL,            -- seconds since 1970
  date           TEXT,
  date_precision TEXT
);
CREATE UNIQUE INDEX file_by_id ON file (file_id);
CREATE INDEX file_by_folder ON file (folder);
CREATE INDEX file_by_project ON file (project, file_id);

-- Files of which only part of the text was read.
CREATE TABLE partial_file (
  file INTEGER PRIMARY KEY REFERENCES file
);

-- Live documents only: a dead number has no row.
CREATE TABLE document (
  document       INTEGER PRIMARY KEY,         -- its number in the parts, from 0
  file           INTEGER NOT NULL REFERENCES file,
  part           TEXT,                        -- NULL for the whole file
  part_id        INTEGER,                     -- doc_id of a part; that of a whole file is its file_id
  kind           TEXT NOT NULL,
  pages          INTEGER,
  copy_group     INTEGER,                     -- the document that leads its copy group; NULL for that one
  version_group  INTEGER                      -- a document of its version group, the same for all of them
);
CREATE INDEX document_by_file ON document (file);
CREATE UNIQUE INDEX document_by_part ON document (part_id) WHERE part_id IS NOT NULL;
CREATE INDEX document_by_copy_group ON document (copy_group) WHERE copy_group IS NOT NULL;
CREATE INDEX document_by_version_group ON document (version_group) WHERE version_group IS NOT NULL;

-- Files that were not read, packed (contracts/parts.md), in the order of their paths.
CREATE TABLE unread (
  first_path TEXT PRIMARY KEY,                -- the path of its first file
  project    INTEGER,
  files      BLOB NOT NULL
);
CREATE INDEX unread_by_project ON unread (project);

-- How many of them, by reason.
CREATE TABLE unread_count (
  project INTEGER NOT NULL REFERENCES project,
  reason  TEXT NOT NULL,
  files   INTEGER NOT NULL,
  PRIMARY KEY (project, reason)
) WITHOUT ROWID;
