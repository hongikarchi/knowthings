import { AnswerView } from '../../components/answer-view/AnswerView';
import { BackNavigation } from '../../components/back-navigation/BackNavigation';
import { Button } from '../../components/button/Button';
import { ErrorState } from '../../components/error-state/ErrorState';
import { MaterialPanel, materialLabel } from '../../components/material-panel/MaterialPanel';
import { PageHeader } from '../../components/page-header/PageHeader';
import { Workspace } from '../../components/workspace/Workspace';
import { citationFrom, citedTarget, targetOf } from '../../lib/conversation';
import { readerApi } from '../../lib/reader-api';
import { useLoaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';
import { useTarget } from '../../lib/use-target';
import { cutWords, statusWords, timeWords } from '../../lib/words';
import { RatingTag } from './RatingTag';

export interface QuestionDetailProps {
  id: string;
  onAskAgain: (question: string) => void;
}

export function QuestionDetail({ id, onAskAgain }: QuestionDetailProps) {
  const { data, error } = useLoaded(
    async () => (await readerApi.list_questions({ question_id: id })).entries[0] ?? 'gone',
    [id],
  );
  const { target, request, open, back } = useTarget();
  const entry = data === 'gone' ? null : data;
  const material = entry?.sources.length
    ? { question: entry.question, kind: '출처', documents: entry.sources }
    : null;
  return (
    <Workspace
      request={request}
      label={material ? materialLabel(material) : ''}
      material={
        material &&
        ((close) => (
          <MaterialPanel
            material={material}
            target={target}
            onOpen={(doc_id) =>
              open(targetOf(doc_id, [], citationFrom(doc_id, entry), entry?.database_version))
            }
            onBack={back}
            onClose={close}
            load={readerApi.get_document}
            open={readerApi.open_file}
          />
        ))
      }
    >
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
              <>
                <AnswerView
                  sentences={entry.sentences}
                  onCite={(c) => {
                    const cited = citedTarget(c, entry, []);
                    if (cited) open(cited);
                  }}
                />
                {cutWords[entry.status] && <p className="ui-quiet">{cutWords[entry.status]}</p>}
              </>
            ) : (
              <p>{statusWords[entry.status]}</p>
            )}
          </>
        )}
      </div>
    </Workspace>
  );
}
