import type { Entry } from '../shared/log.ts';
import { day } from '../shared/daily.ts';
import { badInput, notFound } from '../shared/contracts.ts';

export function conversations(all: Entry[], person: string) {
  const groups = new Map<
    string,
    { conversation_id: string; title: string; last: string; count: number }
  >();
  for (const { conversation_id, question, asked_at } of all.filter((e) => e.person === person)) {
    const group = groups.get(conversation_id) ?? {
      conversation_id,
      title: question,
      last: asked_at,
      count: 0,
    };
    group.title = question;
    group.count++;
    groups.set(conversation_id, group);
  }
  return { conversations: [...groups.values()] };
}

export function history(all: Entry[], person: string, id: string) {
  const entries = all.filter((e) => e.person === person && e.conversation_id === id).reverse();
  if (!entries.length) throw notFound;
  return entries;
}

export function page(all: Entry[], filter: Record<string, string>) {
  const { question_id, from, to, person, rating, cursor, text } = filter;
  const filtered = all.filter(
    (e) =>
      (!question_id || question_id === e.question_id) &&
      (!from || day(e.asked_at) >= from) &&
      (!to || day(e.asked_at) <= to) &&
      (!person || e.person === person) &&
      (!rating || (e.rating ?? 'none') === rating) &&
      (!text ||
        [e.question, ...e.sentences.map((s) => s.text)].some((t) =>
          t.toLowerCase().includes(text.toLowerCase()),
        )),
  );
  const start = cursor === undefined ? 0 : filtered.findIndex((e) => e.question_id === cursor);
  if (start < 0) throw badInput;
  return {
    entries: filtered.slice(start, start + 100),
    next_cursor: filtered[start + 100]?.question_id ?? null,
  };
}
