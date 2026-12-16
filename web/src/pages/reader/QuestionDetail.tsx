import { useState } from 'react';
import { AnswerView } from '../../components/answer-view/AnswerView';
import { BackNavigation } from '../../components/back-navigation/BackNavigation';
import { Button } from '../../components/button/Button';
import { ErrorState } from '../../components/error-state/ErrorState';
import { MaterialPanel, materialLabel } from '../../components/material-panel/MaterialPanel';
import { PageHeader } from '../../components/page-header/PageHeader';
import type { PassageTarget } from '../../components/passage-panel/PassagePanel';
import { Workspace } from '../../components/workspace/Workspace';
import { citationFrom, targetOf } from '../../lib/conversation';
import { readerApi } from '../../lib/reader-api';
import { useLoaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';
import { statusWords, timeWords } from '../../lib/words';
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
  const [target, setTarget] = useState<PassageTarget | null>(null);
  const [request, setRequest] = useState(0);
  const entry = data === 'gone' ? null : data;
  const material = entry?.sources.length
    ? { question: entry.question, kind: '출처', documents: entry.sources }
    : null;
  const open = (next: PassageTarget | null) => {
    setTarget(next);
    setRequest((n) => n + 1);
  };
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
            onBack={() => setTarget(null)}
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
              <AnswerView
                sentences={entry.sentences}
                onCite={(c) => {
                  const source = entry.sources.find((s) => s.number === c.source);
                  if (source) open(targetOf(source.doc_id, [], c, entry.database_version));
                }}
              />
            ) : (
              <p>{statusWords[entry.status]}</p>
            )}
          </>
        )}
      </div>
    </Workspace>
  );
}
