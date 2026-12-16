// The keeper's server as a sample: an update runs by itself in about 15 seconds and is followed by asking.
import type { KeeperApi, KeeperSettings, UpdateDatabaseOutput, UpdateRun } from '../keeper-types';
import type { QuestionEntry } from '../reader-types';
import { answerTo, log } from './answers';
import {
  BUILT_AT,
  countsOf,
  documentOf,
  fail,
  filePage,
  filesOf,
  getDocument,
  projects,
  READ_UP_TO,
  searchResult,
  VERSION,
  wait,
} from './archive';

const changes: UpdateDatabaseOutput = {
  dry_run: true,
  minutes: 4,
  added: [
    '2409 사아자 도서관\\03 회의록\\2차 자문 회의록.hwp',
    '2409 사아자 도서관\\03 회의록\\3차 자문 회의록.hwp',
    '2409 사아자 도서관\\02 계획\\구조 검토.abc',
    '2507 파하 카페\\01 계약\\설계 계약서.pdf',
    '2507 파하 카페\\03 회의록\\1차 회의록.hwp',
  ],
  changed: ['2409 사아자 도서관\\02 계획\\면적표.xlsx', '2507 파하 카페\\00 제안\\상담 기록.docx'],
  moved: [
    {
      from: '2301 가나다 주택\\준공 사진 목록.docx',
      to: '2301 가나다 주택\\06 준공\\준공 사진 목록.docx',
    },
  ],
  removed: ['2205 라마바 사옥\\임시\\메모.docx'],
};
const failed = [{ path: '2409 사아자 도서관\\02 계획\\구조 검토.abc', why: '읽을 수 없는 형식' }];
/** The files an update opens: the new and the changed ones. */
const TO_READ = changes.added.length + changes.changed.length;
const RUN_MS = 15000;

let startedAt = 0;
let stopped: UpdateRun | null = null;
let bad: QuestionEntry[] = log.filter((e) => e.rating === 'bad').reverse();
let settings: KeeperSettings = {
  archive_folders: ['\\\\견본서버\\프로젝트'],
  publish_folder: '\\\\견본서버\\알것',
  spreadsheet: '\\\\견본서버\\공용\\예산과 일정.xlsx',
};

function run(): UpdateRun {
  if (stopped) return stopped;
  const part = startedAt ? Math.min(1, (Date.now() - startedAt) / RUN_MS) : 0;
  const done = part === 1;
  const files_done = Math.round(TO_READ * Math.min(1, Math.max(0, (part - 0.1) / 0.6)));
  return {
    state: !startedAt ? 'none' : done ? 'done' : 'running',
    step: part < 0.1 ? 'list' : part < 0.7 ? 'read' : part < 0.9 ? 'index' : 'publish',
    files_done,
    files_to_do: startedAt ? TO_READ : 0,
    seconds_left: startedAt ? Math.ceil((1 - part) * (RUN_MS / 1000)) : 0,
    read: done ? TO_READ - failed.length : 0,
    failed: done ? failed : [],
  };
}

export const sampleKeeper: KeeperApi = {
  async get_archive() {
    await wait(250);
    const now = run();
    const updated = now.state === 'done';
    return {
      database_version: VERSION,
      built_at: updated ? new Date(startedAt + RUN_MS).toISOString() : BUILT_AT,
      read_up_to: updated ? '2026-12-16' : READ_UP_TO,
      projects: projects.map((p) => ({
        project: { project_id: p.project_id, name: p.name },
        folder_name: p.folder_name,
        counts: countsOf(filesOf(p.project_id)),
      })),
      update:
        now.state === 'running'
          ? {
              started_at: new Date(startedAt).toISOString(),
              files_done: now.files_done,
              files_to_do: now.files_to_do,
            }
          : null,
    };
  },

  async update_database({ dry_run = false }) {
    if (run().state === 'running') fail('update_running', '이미 업데이트하는 중입니다.');
    if (dry_run) {
      await wait(1500);
      return changes;
    }
    startedAt = Date.now();
    stopped = null;
    return { ...changes, dry_run: false };
  },

  async list_bad_answers() {
    await wait(200);
    return { entries: bad };
  },

  async update_bad_answer({ question_id, doc_id }) {
    await wait(200);
    const e =
      bad.find((x) => x.question_id === question_id) ??
      fail('not_found', '질문을 찾을 수 없습니다.');
    bad = bad.filter((x) => x !== e);
    return { ...e, resolution: { resolved_at: new Date().toISOString(), doc_id } };
  },

  async list_project_files({ folder_name, ...page }) {
    await wait(200);
    const p =
      projects.find((x) => x.folder_name === folder_name) ??
      fail('not_found', '프로젝트를 찾을 수 없습니다.');
    return filePage(p.project_id, page);
  },

  async get_update() {
    return run();
  },

  async stop_update() {
    const now = run();
    if (now.state !== 'running') fail('not_found', '진행 중인 업데이트가 없습니다.');
    stopped = { ...now, state: 'stopped', seconds_left: 0 };
    return {};
  },

  async get_settings() {
    return settings;
  },

  async update_settings(input) {
    await wait(300);
    return (settings = input);
  },

  async list_candidates({ question_id }) {
    const { question } =
      bad.find((x) => x.question_id === question_id) ??
      fail('not_found', '질문을 찾을 수 없습니다.');
    await wait(1200);
    return searchResult(answerTo(question, false).found);
  },

  get_document: getDocument,

  async open_file({ doc_id }) {
    documentOf(doc_id);
    return {};
  },
};
