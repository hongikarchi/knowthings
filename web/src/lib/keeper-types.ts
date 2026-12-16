// The shapes of contracts/admin.openapi.json, by the same names. Shapes shared with the reader come from its file,
// as in the contracts.
import type {
  ArchiveDocument,
  ArchiveFile,
  FileCounts,
  GetDocumentInput,
  ProjectRef,
  QuestionEntry,
  SearchDocumentsInput,
  SearchDocumentsOutput,
} from './reader-types';

export interface ArchiveProject {
  project: ProjectRef | null;
  folder_name: string;
  counts: FileCounts;
}

export interface Archive {
  database_version: string | null;
  built_at: string | null;
  read_up_to: string | null;
  projects: ArchiveProject[];
  update: { started_at: string; files_done: number; files_to_do: number } | null;
}

export interface UpdateDatabaseOutput {
  dry_run: boolean;
  added: string[];
  changed: string[];
  moved: { from: string; to: string }[];
  removed: string[];
}

export interface KeeperOperations {
  get_archive(): Promise<Archive>;
  update_database(input: { dry_run?: boolean }): Promise<UpdateDatabaseOutput>;
  list_bad_answers(): Promise<{ entries: QuestionEntry[] }>;
  update_bad_answer(input: { question_id: string; doc_id: number | null }): Promise<QuestionEntry>;
}

// What SPEC's screens need and the contract does not say yet, as in reader-types.ts.

export type UpdateStep = 'list' | 'read' | 'index' | 'publish';

export interface UpdateRun {
  state: 'none' | 'running' | 'done' | 'stopped';
  step: UpdateStep;
  files_done: number;
  files_to_do: number;
  seconds_left: number;
  read: number;
  failed: { path: string; why: string }[];
}

export interface KeeperSettings {
  archive_folders: string[];
  publish_folder: string;
  spreadsheet: string;
}

export interface KeeperExtras {
  list_project_files(input: { folder_name: string }): Promise<{ files: ArchiveFile[] }>;
  estimate_update(): Promise<{ minutes: number }>;
  get_update(): Promise<UpdateRun>;
  stop_update(): Promise<void>;
  get_settings(): Promise<KeeperSettings>;
  update_settings(input: KeeperSettings): Promise<KeeperSettings>;
  /** The reader's operations the keeper's program uses for the bad answers. */
  search_documents(input: SearchDocumentsInput): Promise<SearchDocumentsOutput>;
  get_document(input: GetDocumentInput): Promise<ArchiveDocument>;
  open_file(input: { doc_id: number; what: 'file' | 'folder' }): Promise<void>;
}

export type KeeperApi = KeeperOperations & KeeperExtras;
