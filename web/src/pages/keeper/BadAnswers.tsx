import { useState } from 'react';
import { AllDone } from '../../components/all-done/AllDone';
import { AnswerView } from '../../components/answer-view/AnswerView';
import { Box } from '../../components/box/Box';
import { Button } from '../../components/button/Button';
import { DocumentList } from '../../components/document-list/DocumentList';
import { ErrorState } from '../../components/error-state/ErrorState';
import { InlineError } from '../../components/inline-error/InlineError';
import { List, ListItem } from '../../components/list/List';
import { PageHeader } from '../../components/page-header/PageHeader';
import type { PassageTarget } from '../../components/passage-panel/PassagePanel';
import { Spinner } from '../../components/spinner/Spinner';
import { quoteFrom, targetOf } from '../../lib/conversation';
import { keeperApi } from '../../lib/keeper-api';
import type { QuestionEntry } from '../../lib/reader-types';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import { documentLine, statusWords, timeWords } from '../../lib/words';

export interface BadAnswersProps {
  entries: QuestionEntry[] | null;
  error: string | null;
  openId: number | null;
  onOpen: (target: PassageTarget) => void;
  onResolved: () => void;
}

/** The answers rated bad, one at a time: the one open and how many wait behind it. */
export function BadAnswers({ entries, error, onResolved, ...rest }: BadAnswersProps) {
  const [picked, setPicked] = useState<string | null>(null);
  if (error) return <ErrorState cause={error}>나쁜 답을 열지 못했습니다.</ErrorState>;
  if (!entries) return <Spinner label="true">나쁜 답을 여는 중</Spinner>;
  const entry = entries.find((e) => e.question_id === picked) ?? entries[0];
  if (!entry)
    return (
      <div className="kt-page">
        <PageHeader>나쁜 답</PageHeader>
        <AllDone note="누가 답을 나쁘다고 평가하면 여기에 나옵니다.">
          처리할 나쁜 답이 없습니다.
        </AllDone>
      </div>
    );
  return (
    <div className="kt-page">
      <PageHeader line="질문마다 답이 들어 있는 문서를 고르거나, 자료에 답이 없다고 표시합니다.">
        나쁜 답
      </PageHeader>
      <Box heading={`처리할 질문 ${entries.length}개`}>
        <List lines="two">
          {entries.map((e) => (
            <ListItem
              key={e.question_id}
              selected={e === entry}
              meta={`${e.person} · ${timeWords(e.asked_at)}`}
              onClick={() => setPicked(e.question_id)}
            >
              {e.question}
            </ListItem>
          ))}
        </List>
      </Box>
      <Open key={entry.question_id} entry={entry} onResolved={onResolved} {...rest} />
    </div>
  );
}

function Open({
  entry,
  openId,
  onOpen,
  onResolved,
}: Pick<BadAnswersProps, 'openId' | 'onOpen' | 'onResolved'> & { entry: QuestionEntry }) {
  const candidates = useLoaded(
    async () => (await keeperApi.search_documents({ question: entry.question })).documents,
    [entry.question_id],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resolve = async (doc_id: number | null) => {
    setSaving(true);
    try {
      await keeperApi.update_bad_answer({ question_id: entry.question_id, doc_id });
      onResolved();
    } catch (e) {
      setSaving(false);
      setError(errorWords(e));
    }
  };
  const found = candidates.data ?? [];
  return (
    <>
      <section className="kt-part">
        <h2>{entry.question}</h2>
        {entry.sentences.length ? (
          <AnswerView
            sentences={entry.sentences}
            onCite={(c) => {
              const source = entry.sources.find((s) => s.number === c.source);
              if (source) onOpen(targetOf(source.doc_id, found, c.quote));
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
            onOpen={(doc_id) => onOpen(targetOf(doc_id, found, quoteFrom(doc_id, entry)))}
          />
        )}
      </section>
      <section className="kt-part">
        <h2>답이 들어 있을 만한 문서</h2>
        {!candidates.data && !candidates.error && (
          <Spinner label="true">AI가 문서를 찾는 중</Spinner>
        )}
        {candidates.error && (
          <ErrorState cause={candidates.error}>문서를 찾지 못했습니다.</ErrorState>
        )}
        {found.length > 0 && (
          <Box aria-label="답이 들어 있을 만한 문서">
            <List row="plain" lines="two">
              {found.map((d) => (
                <ListItem
                  key={d.doc_id}
                  meta={documentLine(d)}
                  selected={d.doc_id === openId}
                  action={
                    <>
                      <Button
                        variant="ghost"
                        size="s"
                        onClick={() => onOpen(targetOf(d.doc_id, found, null))}
                      >
                        내용 보기
                      </Button>
                      <Button
                        variant="secondary"
                        size="s"
                        disabled={saving}
                        onClick={() => resolve(d.doc_id)}
                      >
                        이 문서에 답이 있음
                      </Button>
                    </>
                  }
                >
                  {d.file_name}
                </ListItem>
              ))}
            </List>
          </Box>
        )}
        {error && <InlineError>{error}</InlineError>}
        <Button variant="secondary" disabled={saving} onClick={() => resolve(null)}>
          자료에 답이 없음
        </Button>
      </section>
    </>
  );
}
