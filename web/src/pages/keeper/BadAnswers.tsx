import { useState, type ReactNode } from 'react';
import { AllDone } from '../../components/all-done/AllDone';
import { AnswerView } from '../../components/answer-view/AnswerView';
import { Box } from '../../components/box/Box';
import { Button } from '../../components/button/Button';
import { ErrorState } from '../../components/error-state/ErrorState';
import { InlineError } from '../../components/inline-error/InlineError';
import { List, ListItem } from '../../components/list/List';
import { MaterialPanel, materialLabel } from '../../components/material-panel/MaterialPanel';
import { PageHeader } from '../../components/page-header/PageHeader';
import type { PassageTarget } from '../../components/passage-panel/PassagePanel';
import { Spinner } from '../../components/spinner/Spinner';
import { Workspace } from '../../components/workspace/Workspace';
import { targetOf } from '../../lib/conversation';
import { keeperApi } from '../../lib/keeper-api';
import type { QuestionEntry } from '../../lib/reader-types';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import { statusWords, timeWords } from '../../lib/words';

export interface BadAnswersProps {
  entries: QuestionEntry[] | null;
  error: string | null;
  onResolved: () => void;
}

/** The answers rated bad, one at a time: the one open and how many wait behind it. */
export function BadAnswers({ entries, error, onResolved }: BadAnswersProps) {
  const [picked, setPicked] = useState<string | null>(null);
  if (error) return <ErrorState cause={error}>나쁜 답을 열지 못했습니다.</ErrorState>;
  if (!entries) return <Spinner label="true">나쁜 답을 여는 중</Spinner>;
  const entry = entries.find((e) => e.question_id === picked) ?? entries[0];
  if (!entry)
    return (
      <div className="kt-page">
        <PageHeader>나쁜 답</PageHeader>
        <AllDone note="직원이 답을 나쁘다고 평가하면 여기에 나옵니다.">
          처리할 나쁜 답이 없습니다.
        </AllDone>
      </div>
    );
  return (
    <Open key={entry.question_id} entry={entry} onResolved={onResolved}>
      <PageHeader line="직원이 나쁘다고 평가한 답입니다. 답이 들어 있는 문서를 고르거나, 자료에 답이 없다고 표시하세요.">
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
    </Open>
  );
}

/** The open question: its answer under the list of questions, and the candidate documents in the right column. */
function Open({
  entry,
  onResolved,
  children,
}: {
  entry: QuestionEntry;
  onResolved: () => void;
  children: ReactNode;
}) {
  const candidates = useLoaded(
    () => keeperApi.list_candidates({ question_id: entry.question_id }),
    [entry.question_id],
  );
  const [target, setTarget] = useState<PassageTarget | null>(null);
  const [request, setRequest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = (next: PassageTarget | null) => {
    setTarget(next);
    setRequest((n) => n + 1);
  };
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
  const found = candidates.data?.documents ?? [];
  const material = {
    question: entry.question,
    kind: '답이 있을 만한 문서',
    documents: found,
    searching: !candidates.data && !candidates.error,
  };
  return (
    <Workspace
      request={request}
      label={materialLabel(material)}
      material={(close) => (
        <MaterialPanel
          material={material}
          target={target}
          onOpen={(doc_id) =>
            open(targetOf(doc_id, found, null, candidates.data?.database_version))
          }
          onBack={() => setTarget(null)}
          onClose={close}
          load={keeperApi.get_document}
          open={keeperApi.open_file}
          actions={(doc_id) => (
            <Button variant="primary" size="s" disabled={saving} onClick={() => resolve(doc_id)}>
              이 문서에 답이 있음
            </Button>
          )}
        />
      )}
    >
      <div className="kt-page">
        {children}
        <section className="kt-part">
          <h2>{entry.question}</h2>
          {entry.sentences.length ? (
            <AnswerView
              sentences={entry.sentences}
              onCite={(c) => {
                const source = entry.sources.find((s) => s.number === c.source);
                if (source) open(targetOf(source.doc_id, found, c, entry.database_version));
              }}
            />
          ) : (
            <p>{statusWords[entry.status]}</p>
          )}
          {candidates.error && (
            <ErrorState cause={candidates.error}>문서를 찾지 못했습니다.</ErrorState>
          )}
          {error && <InlineError>{error}</InlineError>}
          <div className="kt-row">
            <Button variant="secondary" disabled={!found.length} onClick={() => open(null)}>
              {materialLabel(material)}
            </Button>
            <Button variant="secondary" disabled={saving} onClick={() => resolve(null)}>
              자료에 답이 없음
            </Button>
          </div>
        </section>
      </div>
    </Workspace>
  );
}
