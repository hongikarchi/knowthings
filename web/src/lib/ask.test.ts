import { expect, test } from 'vitest';
import { askQuestion } from './ask';
import { conversation, emptyConversation, type Conversation } from './conversation';
import type { Answer, Connection, CreateAnswerInput, ReaderApi } from './reader-types';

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
  can_widen: true,
});

/** Asks over a made-up server and gives what it was sent and the conversation after it. */
async function ask(
  create_answer: ReaderApi['create_answer'],
  get_connection: () => Promise<Connection>,
  before: Conversation = emptyConversation,
) {
  const sent: CreateAnswerInput[] = [];
  let talk = before;
  const logged = await askQuestion(
    {
      create_answer: (input, onProgress) => {
        sent.push(input);
        return create_answer(input, onProgress);
      },
      get_connection,
    },
    (action) => (talk = conversation(talk, action)),
    {
      question: '얼마?',
      conversation_id: before.id,
      widen: before.turns[0],
      connection: { ai_program: null, file_server: false },
    },
  );
  return { logged, sent: sent[0]!, talk, last: talk.turns.at(-1)! };
}
const signedIn = async () => ({ ai_program: 'claude' as const, file_server: true });

test('the steps and the answer reach the conversation, and the next question goes on with it', async () => {
  const first = await ask(async (_, onProgress) => {
    onProgress?.({ step: 'write', documents: [], database_version: 'v' });
    return answer('not_in_passages');
  }, signedIn);
  expect(first.logged).toBe(true);
  expect(first.sent).toEqual({ request_id: first.last.key, question: '얼마?' });
  expect(first.last).toMatchObject({ step: 'write', signedOut: false, widened: false });
  const again = await ask(async () => answer('answered'), signedIn, first.talk);
  expect(again.sent).toMatchObject({ conversation_id: 'c1', widen: 'q1' });
  expect(again.talk.turns).toHaveLength(2);
  expect(again.last.widened).toBe(true);
});

test('an answer the AI could not write says whether nobody is signed in, by the last known state if need be', async () => {
  const failed = async () => answer('ai_failed');
  expect((await ask(failed, signedIn)).last.signedOut).toBe(false);
  expect((await ask(failed, () => Promise.reject())).last.signedOut).toBe(true);
});

test('a failed question shows the words of the server and is not in the log', async () => {
  const { logged, last } = await ask(() => Promise.reject({ message: '연결 안 됨' }), signedIn);
  expect(logged).toBe(false);
  expect(last).toMatchObject({ error: '연결 안 됨', answer: null });
});
