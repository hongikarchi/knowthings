import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, access } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { validLog, badInput, notFound, noServer, pointerFile } from './contracts.ts';

const pc = hostname();
let counter = 0;
export const questionId = () =>
  [pc.toLowerCase().replace(/[^a-z0-9-]/g, '-'), Date.now(), ++counter].join('-');
export function day(at: string) {
  const date = new Date(at);
  return new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

type Rating = 'good' | 'bad';
export type Question = {
  question_id: string;
  conversation_id: string;
  question: string;
  standalone?: string;
  database_version: string;
  status: string;
  sentences: { text: string }[];
  sources: unknown[];
};
type Event =
  | ({
      kind: 'question';
      read_up_to: string;
      ai_program: string | null;
      widen_of?: string;
    } & Question)
  | { kind: 'rating'; question_id: string; rating: Rating }
  | { kind: 'resolution'; question_id: string; doc_id: number | null };
type Row = Event & { at: string; pc: string; person: string };
export type Entry = Question & {
  asked_at: string;
  person: string;
  rating: Rating | null;
  resolution: { resolved_at: string; doc_id: number | null } | null;
};

async function rows(path: string) {
  let data: string;
  try {
    data = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const result: Row[] = [];
  for (const line of data.split('\n')) {
    if (!line) continue;
    try {
      const row = JSON.parse(line);
      if (validLog(row)) result.push(row as Row);
    } catch {
      /* A concurrent writer can leave a partial last line. */
    }
  }
  return result;
}

async function load(dir: string) {
  const files = (await readdir(dir)).filter((name) => /^\d{4}-\d{2}-\d{2}_.+\.jsonl$/.test(name));
  return (await Promise.all(files.map((file) => rows(join(dir, file))))).flat();
}

function entries(records: Row[]) {
  const byId = new Map<string, Entry>();
  records.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const r of records) {
    if (r.kind !== 'question' || byId.has(r.question_id)) continue;
    const {
      question_id,
      conversation_id,
      question,
      database_version,
      status,
      sentences,
      sources,
      person,
      standalone,
    } = r;
    byId.set(question_id, {
      question_id,
      conversation_id,
      question,
      database_version,
      status,
      sentences,
      sources,
      person,
      standalone,
      asked_at: r.at,
      rating: null,
      resolution: null,
    });
  }
  for (const r of records) {
    const e = byId.get(r.question_id);
    if (!e) continue;
    if (r.kind === 'rating' && r.person === e.person) e.rating ??= r.rating;
    if (r.kind === 'resolution') e.resolution = { doc_id: r.doc_id, resolved_at: r.at };
  }
  return [...byId.values()].reverse();
}

// Keep this PC's own lines locally, scoped to the publication folder. Replay only missing
// lines on reconnect, including after an exit between the local and remote appends.
export function questionLog(home: string, folder: string, locate = async () => folder) {
  const local = join(home, 'log', createHash('sha256').update(folder).digest('hex'));
  let tail = Promise.resolve();
  function serial<T>(fn: () => Promise<T>) {
    const next = tail.then(fn);
    tail = next.then(
      () => {},
      () => {},
    );
    return next;
  }
  async function publish(file: string) {
    const source = await locate();
    if (!source) throw noServer;
    const office = join(source, 'questions');
    await access(join(source, pointerFile));
    await mkdir(office, { recursive: true });
    const target = join(office, file);
    const known = new Set((await rows(target)).map((r) => JSON.stringify(r)));
    const missing = (await rows(join(local, file)))
      .map((r) => JSON.stringify(r))
      .filter((line) => !known.has(line));
    if (missing.length) await appendFile(target, missing.join('\n') + '\n');
  }
  const waiting = new Set<string>();
  let delivery = readdir(local).then(
    (files) => {
      for (const file of files) if (file.endsWith('_' + pc + '.jsonl')) waiting.add(file);
    },
    () => {},
  );
  function sync() {
    delivery = delivery.then(async () => {
      for (const file of waiting) {
        waiting.delete(file);
        try {
          await publish(file);
        } catch {
          waiting.add(file);
          break;
        }
      }
    });
    return delivery;
  }
  async function list(all = false) {
    const own = await load(local).catch(() => []);
    const source = await locate();
    if (!source) return entries(own);
    // The keeper needs the whole log. Only the reader can fall back to local entries.
    const remote = load(join(source, 'questions')).catch(async (error) => {
      if (all) {
        if (error.code !== 'ENOENT') throw noServer;
        // A reachable folder can have no questions yet.
        await access(source).catch(() => {
          throw noServer;
        });
      }
      return [];
    });
    const shared = all
      ? await remote
      : await Promise.race([remote, setTimeout(1500, [], { ref: false })]);
    return entries(shared.concat(own));
  }
  async function write(person: string, event: Event) {
    const at = new Date().toISOString();
    const row = { ...event, person, pc, at };
    if (!validLog(row)) throw badInput;
    const file = day(at) + '_' + pc + '.jsonl';
    await mkdir(local, { recursive: true });
    await appendFile(join(local, file), JSON.stringify(row) + '\n');
    waiting.add(file);
    // A network stall must not keep a completed answer from the screen.
    await Promise.race([sync(), setTimeout(250, undefined, { ref: false })]);
    return at;
  }
  function rate(person: string, question_id: string, rating: Rating) {
    return serial(async () => {
      const e = (await list()).find((q) => q.question_id === question_id);
      if (!e) throw notFound;
      if (e.person !== person)
        throw { code: 'not_the_asker', message: '질문한 사람만 평가할 수 있습니다.' };
      if (e.rating) throw { code: 'already_rated', message: '이미 평가한 답입니다.' };
      await write(person, { kind: 'rating', question_id, rating });
      return { ...e, rating };
    });
  }
  return {
    list,
    rate,
    sync: () => serial(sync),
    append: (person: string, event: Event) => serial(() => write(person, event)),
  };
}
