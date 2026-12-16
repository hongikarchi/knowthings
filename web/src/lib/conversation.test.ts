import { expect, test } from 'vitest';
import {
  conversation,
  emptyConversation,
  isRunning,
  pastConversations,
  quoteFrom,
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

test('an answer that comes after the conversation was left does not enter the new one', () => {
  const left = conversation(asked, { type: 'closed' });
  expect(conversation(left, { type: 'answered', key: 'a', answer: answer('answered') })).toEqual(
    emptyConversation,
  );
});

test('the log gives the newest conversation first and its questions in the order asked', () => {
  const past = pastConversations(log.filter((e) => e.person === '홍길동'));
  expect(past.map((c) => c.id)).toEqual(['sample-6', 'sample-4', 'sample-1']);
  expect(past[0]!.entries.map((e) => e.question_id)).toEqual(['sample-6', 'sample-7']);
});

test('a document opens at the quote, else at the passage found, else with nothing marked', () => {
  const fee = log.find((e) => e.question_id === 'sample-6')!;
  const quote = quoteFrom(103, fee);
  expect(targetOf(103, [], quote).mark).toEqual({
    start: quote!.start_byte,
    length: byteLength(quote!.text),
  });
  expect(targetOf(101, documents, quoteFrom(101, fee)).mark).not.toBeNull();
  expect(targetOf(101, [], null).mark).toBeNull();
});
