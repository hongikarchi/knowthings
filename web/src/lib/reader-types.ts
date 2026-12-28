// The shapes of contracts/reader.openapi.json, by the same names. tests/contract.test.ts holds
// the sample answers to the contract itself.

export type Reason =
  'model' | 'photograph' | 'render' | 'duplicate' | 'too_large' | 'error' | 'no_reader' | 'empty';
export type Rating = 'good' | 'bad';
export type DatePrecision = 'day' | 'month' | 'year';
export type AnswerStatus = 'answered' | 'not_in_passages' | 'no_match' | 'ai_late' | 'ai_failed';

export interface ApiError {
  code: string;
  message: string;
}

export interface ProjectRef {
  project_id: number;
  name: string;
}

export interface DocumentRef {
  doc_id: number;
  file_id: number;
  part: string | null;
  project: ProjectRef | null;
  path: string;
  file_name: string;
  date: string | null;
  date_precision: DatePrecision | null;
  kind: string;
}

export interface Passage {
  start_byte: number;
  byte_length: number;
  text: string;
}

export interface RankedDocument extends DocumentRef {
  rank: number;
  passages: Passage[];
  copies: string[];
}

export interface Card {
  field: string;
  text: string;
  doc_ids: number[];
}

export interface SearchDocumentsInput {
  question: string;
  extra_terms?: string[];
}

export interface SearchDocumentsOutput {
  database_version: string;
  read_up_to: string;
  projects: ProjectRef[];
  documents: RankedDocument[];
  project_facts: Card[];
  weak_match: boolean;
  /** The meaning model has not arrived, so only the words were searched. */
  words_only?: true;
}

export interface GetDocumentInput {
  database_version?: string;
  doc_id: number;
  start_byte?: number;
  end_byte?: number;
}

export interface ArchiveDocument extends DocumentRef {
  database_version: string;
  folder: string;
  pages: number | null;
  char_count: number;
  byte_count: number;
  copies: string[];
  versions: DocumentRef[];
  start_byte: number;
  end_byte: number;
  more: boolean;
  text: string;
}

export interface ProjectFacts {
  project_id: number;
  folder_name: string;
  name: string;
  aliases: string[];
  start_month: string | null;
  period: string | null;
  use: string | null;
  size: string | null;
  client_kind: string | null;
}

export interface FileCounts {
  files: number;
  read: number;
  not_read: Partial<Record<Reason, number>>;
}

export interface Project extends ProjectFacts {
  cards: Card[];
  files: FileCounts;
}

export interface ArchiveFile {
  file_id: number;
  project: ProjectRef | null;
  path: string;
  folder: string;
  name: string;
  extension: string;
  size_bytes: number;
  modified_at: string;
  state: 'read' | 'not_read';
  reason: Reason | null;
  date: string | null;
  date_precision: DatePrecision | null;
  doc_ids: number[];
}

export interface Source extends DocumentRef {
  number: number;
}

export interface Citation {
  source: number;
  passage: Pick<Passage, 'start_byte' | 'byte_length'>;
  quote: { text: string; start_byte: number } | null;
}

export interface Sentence {
  text: string;
  citations: Citation[];
  checked: boolean;
}

export interface Answer {
  question_id: string;
  conversation_id: string;
  database_version: string;
  read_up_to: string;
  status: AnswerStatus;
  ai_program: 'claude' | 'codex' | null;
  sentences: Sentence[];
  sources: Source[];
  found: DocumentRef[];
  can_widen: boolean;
}

export interface CreateAnswerInput {
  request_id: string;
  question: string;
  conversation_id?: string;
  widen?: string;
}

export interface QuestionEntry {
  database_version: string;
  standalone?: string;
  question_id: string;
  conversation_id: string;
  asked_at: string;
  person: string;
  question: string;
  status: AnswerStatus;
  sentences: Sentence[];
  sources: Source[];
  rating: Rating | null;
  resolution: { resolved_at: string; doc_id: number | null } | null;
}

export interface ListQuestionsInput {
  question_id?: string;
  text?: string;
  from?: string;
  to?: string;
  person?: string;
  rating?: Rating | 'none';
  cursor?: string;
}

export interface CopyProgress {
  what: 'documents' | 'search';
  percent: number;
  minutes_left?: number;
}

export interface DatabaseState {
  progress: CopyProgress | null;
  database_version: string | null;
  built_at: string | null;
  read_up_to: string | null;
  copying: string | null;
  /** What is missing on this PC is read from the file server. */
  partial?: boolean;
  /** Why the data stopped arriving. */
  problem?: ApiError;
}

export type AnswerProgress =
  | { step: 'wait'; for: 'data' | 'model' }
  | { step: 'understand' | 'check' }
  | { step: 'search'; standalone?: string }
  | { step: 'write'; documents: RankedDocument[]; database_version: string; words_only?: true }
  /** The next sentence, checked, with the sources of all sentences so far. */
  | { step: 'write'; sentence: Sentence; sources: Source[] };

export interface ConversationSummary {
  conversation_id: string;
  title: string;
  last: string;
  count: number;
}

export interface FilePageInput {
  cursor?: string;
  limit?: number;
}

export interface FilePage {
  files: ArchiveFile[];
  next_cursor: string | null;
}

export interface ReaderSettings {
  database_folder: string;
  person: string;
}

export interface Connection {
  /** The AI program signed in on this PC; null when none is. */
  ai_program: 'claude' | 'codex' | null;
  file_server: boolean;
}

/** The window receives progress lines through callbacks and the terminal result through the promise. */
export interface ReaderApi {
  search_documents(input: SearchDocumentsInput): Promise<SearchDocumentsOutput>;
  get_document(input: GetDocumentInput): Promise<ArchiveDocument>;
  list_projects(input: { text?: string }): Promise<{ projects: ProjectFacts[] }>;
  get_project(input: { project_id: number }): Promise<Project>;
  list_project_files(input: { project_id: number } & FilePageInput): Promise<FilePage>;
  list_questions(
    input: ListQuestionsInput,
  ): Promise<{ entries: QuestionEntry[]; next_cursor: string | null }>;
  list_conversations(): Promise<{ conversations: ConversationSummary[] }>;
  get_conversation(input: { conversation_id: string }): Promise<{ entries: QuestionEntry[] }>;
  get_database(): Promise<DatabaseState>;
  create_answer(
    input: CreateAnswerInput,
    onProgress?: (progress: AnswerProgress) => void,
    /** An answer found by words alone, until the promise gives the one that takes its place. */
    onDraft?: (draft: Answer) => void,
  ): Promise<Answer>;
  /** Starts the AI program for the next question. */
  prepare_answer(input: { conversation_id?: string }): Promise<Record<string, never>>;
  stop_answer(input: { request_id: string }): Promise<Record<string, never>>;
  update_answer(input: { question_id: string; rating: Rating }): Promise<QuestionEntry>;
  get_settings(): Promise<ReaderSettings>;
  update_settings(input: ReaderSettings): Promise<ReaderSettings>;
  get_connection(): Promise<Connection>;
  copy_database(onProgress: (progress: CopyProgress) => void): Promise<DatabaseState>;
  open_file(input: { doc_id: number; what: 'file' | 'folder' }): Promise<Record<string, never>>;
}
