// One conversation on the Ask screen: its questions in order, what is known of each while it runs, and its answer.
import type { PassageTarget } from '../components/passage-panel/PassagePanel';
import { byteLength } from './bytes';
import type {
  Answer,
  AnswerProgress,
  Citation,
  DocumentRef,
  QuestionEntry,
  RankedDocument,
  Rating,
  Sentence,
  Source,
} from './reader-types';

export interface Turn {
  key: string;
  question: string;
  /** Asked again with wider words. */
  widened: boolean;
  /** The question a follow-up was turned into before the search. */
  standalone: string | null;
  step: AnswerProgress['step'];
  found: RankedDocument[];
  answer: Pick<Answer, 'question_id' | 'status' | 'sentences' | 'sources' | 'can_widen'> | null;
  /** No answer because no AI program was signed in when it was asked. */
  signedOut: boolean;
  error: string | null;
  rating: Rating | null;
}

export interface Conversation {
  id: string | null;
  turns: Turn[];
}

export const emptyConversation: Conversation = { id: null, turns: [] };

export type ConversationAction =
  | { type: 'asked'; key: string; question: string; widened?: boolean }
  | { type: 'progress'; key: string; progress: AnswerProgress }
  | { type: 'answered'; key: string; answer: Answer; signedOut?: boolean }
  | { type: 'failed'; key: string; error: string }
  | { type: 'rated'; question_id: string; rating: Rating }
  | { type: 'opened'; entries: QuestionEntry[] }
  | { type: 'closed' };

export function conversation(state: Conversation, action: ConversationAction): Conversation {
  const change = (key: string, part: (t: Turn) => Partial<Turn>): Conversation => ({
    ...state,
    turns: state.turns.map((t) => (t.key === key ? { ...t, ...part(t) } : t)),
  });
  switch (action.type) {
    case 'asked':
      return {
        ...state,
        turns: [
          ...state.turns,
          {
            key: action.key,
            question: action.question,
            widened: action.widened ?? false,
            standalone: null,
            step: state.turns.length ? 'understand' : 'search',
            found: [],
            answer: null,
            signedOut: false,
            error: null,
            rating: null,
          },
        ],
      };
    case 'progress':
      return change(action.key, (t) => ({
        step: action.progress.step,
        standalone: action.progress.standalone ?? t.standalone,
        found: action.progress.documents ?? t.found,
      }));
    case 'answered': {
      // an answer to a conversation that was left meanwhile belongs to the log, not to the one now open
      if (!state.turns.some((t) => t.key === action.key)) return state;
      return {
        ...change(action.key, () => ({
          answer: action.answer,
          signedOut: action.signedOut ?? false,
        })),
        id: state.id ?? action.answer.conversation_id,
      };
    }
    case 'failed':
      return change(action.key, () => ({ error: action.error }));
    case 'rated':
      return {
        ...state,
        turns: state.turns.map((t) =>
          t.answer?.question_id === action.question_id ? { ...t, rating: action.rating } : t,
        ),
      };
    case 'opened':
      return {
        id: action.entries[0]?.conversation_id ?? null,
        turns: action.entries.map((e) => ({
          key: e.question_id,
          question: e.question,
          widened: false,
          standalone: null,
          step: 'check',
          found: [],
          answer: { ...e, can_widen: false },
          signedOut: false,
          error: null,
          rating: e.rating,
        })),
      };
    case 'closed':
      return emptyConversation;
  }
}

export const isRunning = (c: Conversation): boolean => {
  const last = c.turns.at(-1);
  return !!last && !last.answer && !last.error;
};

/** The documents shown under an answer: the sources it used, else those the search found. */
export function shownDocuments(turn: Turn): {
  kind: 'sources' | 'found';
  documents: DocumentRef[];
} {
  return turn.answer?.status === 'answered'
    ? { kind: 'sources', documents: turn.answer.sources }
    : { kind: 'found', documents: turn.found };
}

export interface PastConversation {
  id: string;
  title: string;
  last: string;
  entries: QuestionEntry[];
}

/** The log's entries as conversations: the newest conversation first, the questions of each in the order asked. */
export function pastConversations(entries: QuestionEntry[]): PastConversation[] {
  const byId = new Map<string, QuestionEntry[]>();
  for (const e of entries) byId.set(e.conversation_id, [...(byId.get(e.conversation_id) ?? []), e]);
  return [...byId]
    .map(([id, own]) => {
      const inOrder = [...own].sort((a, b) => Date.parse(a.asked_at) - Date.parse(b.asked_at));
      return { id, title: inOrder[0]!.question, last: inOrder.at(-1)!.asked_at, entries: inOrder };
    })
    .sort((a, b) => Date.parse(b.last) - Date.parse(a.last));
}

/** Where a document is opened: at the quote a sentence gives, else at the passage the search found in it, else at
    its beginning with nothing marked (the contract gives no place for a sentence without a quote). */
export function targetOf(
  doc_id: number,
  found: RankedDocument[],
  quote: Citation['quote'],
): PassageTarget {
  if (quote) return { doc_id, mark: { start: quote.start_byte, length: byteLength(quote.text) } };
  const passage = found.find((d) => d.doc_id === doc_id)?.passages[0];
  return {
    doc_id,
    mark: passage ? { start: passage.start_byte, length: passage.byte_length } : null,
  };
}

/** The first quote an answer takes from a document. */
export function quoteFrom(
  doc_id: number,
  answer: { sentences: Sentence[]; sources: Source[] } | null,
): Citation['quote'] {
  const number = answer?.sources.find((s) => s.doc_id === doc_id)?.number;
  return (
    answer?.sentences.flatMap((s) => s.citations).find((c) => c.source === number && c.quote)
      ?.quote ?? null
  );
}
