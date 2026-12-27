import { expect, test } from 'vitest';
import {
  conversation,
  emptyConversation,
  isRunning,
  citationFrom,
  citedTarget,
  shownDocuments,
  targetOf,
} from './conversation';
import { byteLength } from './bytes';
import type { Answer } from './reader-types';
import { log } from './sample/answers';
import { searchResult } from './sample/archive';

const answer = (status: Answer['status']): Answer => ({
  question_id: 'q1',
  conversation_id: 'c1',
  database_version: 'v',
  read_up_to: '2026-12-14',
  status,
  ai_program: null,
  sentences: [],
  sources: [],
  found: [],
  can_widen: false,
});
const documents = searchResult([103, 101]).documents;
const asked = conversation(emptyConversation, { type: 'asked', key: 'a', question: '얼마?' });

test('the documents found are kept while the answer is written and shown when there is none', () => {
  const found = conversation(asked, {
    type: 'progress',
    key: 'a',
    progress: { step: 'write', documents },
  });
  expect(isRunning(found)).toBe(true);
  const late = conversation(found, { type: 'answered', key: 'a', answer: answer('ai_late') });
  expect(isRunning(late)).toBe(false);
  expect(shownDocuments(late.turns[0]!)).toEqual({ kind: 'found', documents });
  expect(late.id).toBe('c1');
});

test('an answer found by words alone gives way to the real one, and stays when that fails', () => {
  const waiting = conversation(asked, {
    type: 'progress',
    key: 'a',
    progress: { step: 'wait', for: 'model' },
  });
  expect(waiting.turns[0]).toMatchObject({ step: 'wait', waitedFor: 'model' });
  const draft = conversation(waiting, { type: 'drafted', key: 'a', answer: answer('answered') });
  expect(isRunning(draft)).toBe(false);
  expect(draft.turns[0]!.draft).toBe('replaced');
  const failed = conversation(draft, { type: 'failed', key: 'a', error: '연결 끊김' });
  expect(failed.turns[0]).toMatchObject({ draft: 'stays', error: null });
  const real = { ...answer('answered'), question_id: 'q2' };
  const last = conversation(draft, { type: 'answered', key: 'a', answer: real }).turns[0]!;
  expect([last.draft, last.answer?.question_id]).toEqual([null, 'q2']);
});

test('an answer that comes after the conversation was left does not enter the new one', () => {
  const left = conversation(asked, { type: 'closed' });
  expect(conversation(left, { type: 'answered', key: 'a', answer: answer('answered') })).toEqual(
    emptyConversation,
  );
});

test('a document opens at the quote, else at the passage found, else with nothing marked', () => {
  const fee = log.find((e) => e.question_id === 'sample-6')!;
  const citation = citationFrom(103, fee)!;
  const quote = citation.quote!;
  expect(targetOf(103, [], citation).mark).toEqual({
    start: quote.start_byte,
    length: byteLength(quote.text),
  });
  expect(targetOf(101, [], citationFrom(101, fee)).mark).not.toBeNull();
  expect(targetOf(101, [], null).mark).toBeNull();
});

test('a pressed citation opens its source in the version it was answered from, or nothing', () => {
  const fee = log.find((e) => e.question_id === 'sample-6')!;
  const citation = citationFrom(103, fee)!;
  expect(citedTarget(citation, fee, [])).toEqual(targetOf(103, [], citation, fee.database_version));
  expect(citedTarget({ ...citation, source: 99 }, fee, [])).toBeNull();
});
