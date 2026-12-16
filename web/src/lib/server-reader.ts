import type { ApiError, ReaderApi } from './reader-types';

const disconnected = () => new Error('알것과 연결이 끊겼습니다. 다시 시도해 주세요.');

async function post(operation: keyof ReaderApi, input: object) {
  const response = await fetch(`/api/${operation}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }).catch(() => {
    throw disconnected();
  });
  if (!response.ok) throw await response.json();
  return response;
}

async function read<T>(operation: keyof ReaderApi, input = {}): Promise<T> {
  return (await post(operation, input)).json();
}

/** A network chunk can split a UTF-8 character or contain several complete events. */
async function stream<P, T>(
  operation: 'create_answer' | 'copy_database',
  input: object,
  onProgress?: (progress: P) => void,
): Promise<T> {
  const response = await post(operation, input);
  if (!response.body) throw disconnected();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw disconnected();
      });
      if (done) throw disconnected();
      const lines = (pending + value).split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        const event: { progress: P } | { error: ApiError } | { answer: T } | { database: T } =
          JSON.parse(line);
        if ('error' in event) throw event.error;
        if ('progress' in event) onProgress?.(event.progress);
        else return 'answer' in event ? event.answer : event.database;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export const serverReader: ReaderApi = {
  search_documents: (input) => read('search_documents', input),
  get_document: (input) => read('get_document', input),
  list_projects: (input) => read('list_projects', input),
  get_project: (input) => read('get_project', input),
  list_project_files: (input) => read('list_project_files', input),
  list_questions: (input) => read('list_questions', input),
  list_conversations: () => read('list_conversations'),
  get_conversation: (input) => read('get_conversation', input),
  get_database: () => read('get_database'),
  create_answer: (input, progress) => stream('create_answer', input, progress),
  stop_answer: (input) => read('stop_answer', input),
  update_answer: (input) => read('update_answer', input),
  get_settings: () => read('get_settings'),
  update_settings: (input) => read('update_settings', input),
  get_connection: () => read('get_connection'),
  copy_database: (progress) => stream('copy_database', {}, progress),
  open_file: (input) => read('open_file', input),
};
