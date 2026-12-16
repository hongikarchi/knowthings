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
}

export interface GetDocumentInput {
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
  question: string;
  conversation_id?: string;
  widen?: string;
}

export interface QuestionEntry {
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
  from?: string;
  to?: string;
  person?: string;
  rating?: Rating | 'none';
  cursor?: string;
}

export interface DatabaseState {
  database_version: string | null;
  built_at: string | null;
  read_up_to: string | null;
  copying: string | null;
}

/** The operations of the contract the reader's window calls. */
export interface ReaderOperations {
  search_documents(input: SearchDocumentsInput): Promise<SearchDocumentsOutput>;
  get_document(input: GetDocumentInput): Promise<ArchiveDocument>;
  list_projects(input: { text?: string }): Promise<{ projects: ProjectFacts[] }>;
  get_project(input: { project_id: number }): Promise<Project>;
  list_questions(
    input: ListQuestionsInput,
  ): Promise<{ entries: QuestionEntry[]; next_cursor: string | null }>;
  get_database(): Promise<DatabaseState>;
  /** `onProgress` is not in the contract: see AnswerProgress. */
  create_answer(
    input: CreateAnswerInput,
    onProgress?: (progress: AnswerProgress) => void,
  ): Promise<Answer>;
  update_answer(input: { question_id: string; rating: Rating }): Promise<QuestionEntry>;
}

// What SPEC's screens need and the contract does not say yet. Each is a question for the contract, to be settled
// before the server is written.

/** Which step of a question is running, the question a follow-up was turned into, and the documents found. */
export interface AnswerProgress {
  step: 'understand' | 'search' | 'write' | 'check';
  standalone?: string;
  documents?: RankedDocument[];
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

export interface ReaderExtras {
  list_project_files(input: { project_id: number }): Promise<{ files: ArchiveFile[] }>;
  get_settings(): Promise<ReaderSettings>;
  update_settings(input: ReaderSettings): Promise<ReaderSettings>;
  get_connection(): Promise<Connection>;
  /** Copies the database and then the search file for the first time; calls back with 0 to 100 for each. */
  copy_database(onProgress: (what: 'documents' | 'search', percent: number) => void): Promise<void>;
  open_file(input: { doc_id: number; what: 'file' | 'folder' }): Promise<void>;
}

export type ReaderApi = ReaderOperations & ReaderExtras;
