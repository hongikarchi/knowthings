// One conversation on the Ask screen: its questions in order, what is known of each while it runs, and its answer.
import type { PassageTarget } from '../components/passage-panel/PassagePanel';
import { byteLength } from './bytes';
import type {
  Answer,
  AnswerProgress,
  Citation,
  ConversationSummary,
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
  answer: Pick<
    Answer,
    'database_version' | 'question_id' | 'status' | 'sentences' | 'sources' | 'can_widen'
  > | null;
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
        standalone:
          action.progress.step === 'search' ? (action.progress.standalone ?? null) : t.standalone,
        found: action.progress.step === 'write' ? action.progress.documents : t.found,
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
          standalone: e.standalone ?? null,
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

/** The log is newest first, so the earliest question of each conversation supplies its title last. */
export function pastConversations(entries: QuestionEntry[]): ConversationSummary[] {
  const byId = new Map<string, ConversationSummary>();
  for (const { conversation_id, question, asked_at } of entries) {
    const current = byId.get(conversation_id);
    if (current) {
      current.title = question;
      current.count++;
    } else
      byId.set(conversation_id, { conversation_id, title: question, last: asked_at, count: 1 });
  }
  return [...byId.values()];
}

/** A citation keeps its own location even when opened again without the search results. */
export function targetOf(
  doc_id: number,
  found: RankedDocument[],
  citation: Citation | null,
  database_version?: string,
): PassageTarget {
  const quote = citation?.quote;
  if (quote)
    return {
      doc_id,
      database_version,
      mark: { start: quote.start_byte, length: byteLength(quote.text) },
    };
  const passage = citation?.passage ?? found.find((d) => d.doc_id === doc_id)?.passages[0];
  return {
    doc_id,
    database_version,
    mark: passage ? { start: passage.start_byte, length: passage.byte_length } : null,
  };
}

/** Prefer a quote when opening a source from the document list. */
export function citationFrom(
  doc_id: number,
  answer: { sentences: Sentence[]; sources: Source[] } | null,
): Citation | null {
  const number = answer?.sources.find((s) => s.doc_id === doc_id)?.number;
  const citations = answer?.sentences
    .flatMap((s) => s.citations)
    .filter((c) => c.source === number);
  return citations?.find((c) => c.quote) ?? citations?.[0] ?? null;
}
