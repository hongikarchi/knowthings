import type { ConversationAction, Turn } from './conversation';
import type { Connection, ReaderApi } from './reader-types';
import { errorWords } from './use-loaded';

export interface Question {
  question: string;
  /** The conversation it goes on with; null starts one. */
  conversation_id: string | null;
  /** The question asked again with wider words. */
  widen?: Turn | undefined;
  /** What was last known of the sign-in, for when it cannot be asked. */
  connection: Connection | null;
}

/** Asks a question and tells the conversation each step and how it ended. True when an answer came: the log has it. */
export async function askQuestion(
  api: Pick<ReaderApi, 'create_answer' | 'get_connection'>,
  dispatch: (action: ConversationAction) => void,
  { question, conversation_id, widen, connection }: Question,
): Promise<boolean> {
  const key = crypto.randomUUID();
  dispatch({ type: 'asked', key, question, widened: !!widen });
  try {
    const answer = await api.create_answer(
      {
        request_id: key,
        question,
        ...(conversation_id ? { conversation_id } : {}),
        ...(widen?.answer ? { widen: widen.answer.question_id } : {}),
      },
      (progress) => dispatch({ type: 'progress', key, progress }),
      (answer) => dispatch({ type: 'drafted', key, answer }),
    );
    // the contract says only that no AI program could answer; whether one is signed in is asked for then
    const signedOut =
      answer.status === 'ai_failed' &&
      (await api.get_connection().catch(() => connection))?.ai_program === null;
    dispatch({ type: 'answered', key, answer, signedOut });
    return true;
  } catch (e) {
    dispatch({ type: 'failed', key, error: errorWords(e) });
    return false;
  }
}
