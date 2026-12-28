// One conversation on the Ask screen: its questions in order, what is known of each while it runs, and its answer.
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
  /** What had to arrive on this PC before the search. */
  waitedFor: 'data' | 'model' | null;
  found: RankedDocument[];
  answer: Pick<
    Answer,
    'database_version' | 'question_id' | 'status' | 'sentences' | 'sources' | 'can_widen'
  > | null;
  /** What has come of an answer still being written. */
  written: Pick<Answer, 'database_version' | 'sentences' | 'sources'> | null;
  /** The answer was found by words alone. It is replaced when the search is ready, or stays when that fails. */
  draft: 'replaced' | 'stays' | null;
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
  | { type: 'drafted'; key: string; answer: Answer }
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
            waitedFor: null,
            found: [],
            answer: null,
            written: null,
            draft: null,
            signedOut: false,
            error: null,
            rating: null,
          },
        ],
      };
    case 'progress':
      return change(action.key, (t) => progressed(t, action.progress));
    case 'answered':
    case 'drafted': {
      // an answer to a conversation that was left meanwhile belongs to the log, not to the one now open
      if (!state.turns.some((t) => t.key === action.key)) return state;
      return {
        ...change(action.key, () => ({
          answer: action.answer,
          draft: action.type === 'drafted' ? 'replaced' : null,
          signedOut: action.type === 'answered' && !!action.signedOut,
        })),
        id: state.id ?? action.answer.conversation_id,
      };
    }
    case 'failed':
      return change(action.key, (t) => ({
        error: t.answer ? null : action.error,
        draft: t.draft && 'stays',
      }));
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
          waitedFor: null,
          found: [],
          answer: { ...e, can_widen: false },
          written: null,
          draft: null,
          signedOut: false,
          error: null,
          rating: e.rating,
        })),
      };
    case 'closed':
      return emptyConversation;
  }
}

function progressed(t: Turn, p: AnswerProgress): Partial<Turn> {
  const { step } = p;
  if (step === 'search') return { step, standalone: p.standalone ?? null };
  if (step === 'wait') return { step, waitedFor: p.for };
  if (step !== 'write') return { step };
  if ('documents' in p)
    return {
      step,
      found: p.documents,
      written: { database_version: p.database_version, sentences: [], sources: [] },
      draft: p.words_only ? 'replaced' : t.draft,
    };
  const { sentence, sources } = p;
  return {
    step,
    written: t.written && { ...t.written, sentences: [...t.written.sentences, sentence], sources },
  };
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

/** A document to show, and the bytes of it a sentence rests on when they are known. */
export interface PassageTarget {
  database_version?: string;
  doc_id: number;
  mark: { start: number; length: number } | null;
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

/** What a pressed citation opens; nothing when the answer does not name its source. */
export function citedTarget(
  citation: Citation,
  answer: { sources: Source[]; database_version: string },
  found: RankedDocument[],
): PassageTarget | null {
  const source = answer.sources.find((s) => s.number === citation.source);
  return source ? targetOf(source.doc_id, found, citation, answer.database_version) : null;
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
