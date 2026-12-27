import { notFound } from '../shared/contracts.ts';
import type { Handler } from '../shared/http.ts';
import { questionLog } from '../shared/log.ts';
import type { archive } from './archive.ts';

type Archive = Pick<ReturnType<typeof archive>, 'call' | 'candidates'>;

export function reviews(home: string, folder: string, data: Archive) {
  const log = questionLog(home, folder);
  const saving = new Set<string>();
  async function pending() {
    return (await log.list(true)).filter((e) => e.rating === 'bad' && !e.resolution).reverse();
  }
  async function lookup(id: string) {
    const entry = (await pending()).find((e) => e.question_id === id);
    if (!entry) throw notFound;
    return entry;
  }
  const handle: Handler = async (op, { question_id, doc_id }) => {
    if (op === 'list_bad_answers') return { entries: await pending() };
    if (op === 'list_candidates') {
      const { standalone, question } = await lookup(question_id);
      return data.candidates(standalone ?? question);
    }
    if (op !== 'update_bad_answer' || saving.has(question_id)) throw notFound;
    saving.add(question_id);
    try {
      const entry = await lookup(question_id);
      if (doc_id !== null) await data.call('get_document', { doc_id, end_byte: 0 });
      const resolved_at = await log.append('관리자', { kind: 'resolution', question_id, doc_id });
      return { ...entry, resolution: { resolved_at, doc_id } };
    } finally {
      saving.delete(question_id);
    }
  };
  return { handle, sync: log.sync };
}
