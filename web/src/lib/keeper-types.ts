// The shapes of contracts/admin.openapi.json, by the same names. Shapes shared with the reader come from its file,
// as in the contracts.
import type {
  ApiError,
  FilePage,
  FilePageInput,
  FileCounts,
  ReaderApi,
  ProjectRef,
  QuestionEntry,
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
  partial?: string[];
  update: { started_at: string; files_done: number; files_to_do: number } | null;
}

export interface UpdateDatabaseOutput {
  dry_run: boolean;
  minutes: number;
  added: string[];
  added_count?: number;
  skipped_folders?: number;
  changed: string[];
  retry?: string[];
  moved: { from: string; to: string }[];
  removed: string[];
}

export type UpdateStep = 'list' | 'read' | 'index' | 'publish';

export type UpdateRun = (
  { state: 'none' | 'running' | 'done' | 'stopped' } | { state: 'failed'; error: ApiError }
) & {
  step: UpdateStep;
  files_done: number;
  files_to_do: number;
  seconds_left: number;
  read: number;
  partial?: string[];
  failed: { path: string; why: string }[];
};

export interface KeeperSettings {
  archive_folders: string[];
  publish_folder: string;
  spreadsheet: string;
}

export interface KeeperApi extends Pick<ReaderApi, 'get_document' | 'open_file'> {
  get_archive(): Promise<Archive>;
  update_database(input: { dry_run?: boolean }): Promise<UpdateDatabaseOutput>;
  list_bad_answers(): Promise<{ entries: QuestionEntry[] }>;
  update_bad_answer(input: { question_id: string; doc_id: number | null }): Promise<QuestionEntry>;
  list_project_files(input: { folder_name: string } & FilePageInput): Promise<FilePage>;
  get_update(): Promise<UpdateRun>;
  stop_update(): Promise<Record<string, never>>;
  get_settings(): Promise<KeeperSettings>;
  update_settings(input: KeeperSettings): Promise<KeeperSettings>;
  list_candidates(input: { question_id: string }): Promise<SearchDocumentsOutput>;
}
