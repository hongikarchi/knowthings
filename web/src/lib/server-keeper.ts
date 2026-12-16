import type { KeeperApi } from './keeper-types';
import { read } from './server';

export const serverKeeper: KeeperApi = {
  get_archive: () => read('get_archive'),
  list_project_files: (input) => read('list_project_files', input),
  get_document: (input) => read('get_document', input),
  open_file: (input) => read('open_file', input),
  update_database: (input) => read('update_database', input),
  get_update: () => read('get_update'),
  stop_update: () => read('stop_update'),
  list_bad_answers: () => read('list_bad_answers'),
  list_candidates: (input) => read('list_candidates', input),
  update_bad_answer: (input) => read('update_bad_answer', input),
  get_settings: () => read('get_settings'),
  update_settings: (input) => read('update_settings', input),
};
