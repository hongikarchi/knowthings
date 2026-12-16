import { AnswerView } from '../../components/answer-view/AnswerView';
import { BackNavigation } from '../../components/back-navigation/BackNavigation';
import { Button } from '../../components/button/Button';
import { DocumentList } from '../../components/document-list/DocumentList';
import { ErrorState } from '../../components/error-state/ErrorState';
import { PageHeader } from '../../components/page-header/PageHeader';
import type { PassageTarget } from '../../components/passage-panel/PassagePanel';
import { quoteFrom, targetOf } from '../../lib/conversation';
import { readerApi } from '../../lib/reader-api';
import { useLoaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';
import { statusWords, timeWords } from '../../lib/words';
import { RatingTag } from './RatingTag';

export interface QuestionDetailProps {
  id: string;
  openId: number | null;
  onOpen: (target: PassageTarget) => void;
  onAskAgain: (question: string) => void;
}

export function QuestionDetail({ id, openId, onOpen, onAskAgain }: QuestionDetailProps) {
  const { data, error } = useLoaded(
    async () =>
      (await readerApi.list_questions({})).entries.find((e) => e.question_id === id) ?? 'gone',
    [id],
  );
  const entry = data === 'gone' ? null : data;
  return (
    <div className="kt-page" data-width="text">
      <div>
        <BackNavigation type="arrow-label" onClick={() => go('questions')}>
          질문 기록
        </BackNavigation>
      </div>
      {(error || data === 'gone') && (
        <ErrorState cause={error}>이 질문을 찾지 못했습니다.</ErrorState>
      )}
      {entry && (
        <>
          <PageHeader
            marks={<RatingTag rating={entry.rating} />}
            line={`${entry.person} · ${timeWords(entry.asked_at)}`}
            actions={
              <Button variant="secondary" onClick={() => onAskAgain(entry.question)}>
                다시 묻기
              </Button>
            }
          >
            {entry.question}
          </PageHeader>
          {entry.sentences.length ? (
            <AnswerView
              sentences={entry.sentences}
              onCite={(c) => {
                const source = entry.sources.find((s) => s.number === c.source);
                if (source) onOpen(targetOf(source.doc_id, [], c.quote));
              }}
            />
          ) : (
            <p>답이 없는 질문입니다: {statusWords[entry.status]}</p>
          )}
          {entry.sources.length > 0 && (
            <DocumentList
              heading="출처"
              documents={entry.sources}
              openId={openId}
              onOpen={(doc_id) => onOpen(targetOf(doc_id, [], quoteFrom(doc_id, entry)))}
            />
          )}
        </>
      )}
    </div>
  );
}
