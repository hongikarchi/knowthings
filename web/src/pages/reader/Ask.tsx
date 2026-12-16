import { useEffect, useRef, useState } from 'react';
import '../../lib/ui/topics/ai.css';
import { AnswerView } from '../../components/answer-view/AnswerView';
import { AskBox } from '../../components/ask-box/AskBox';
import { Banner } from '../../components/banner/Banner';
import { Button } from '../../components/button/Button';
import { DocumentList } from '../../components/document-list/DocumentList';
import type { PassageTarget } from '../../components/passage-panel/PassagePanel';
import { StepList } from '../../components/step-list/StepList';
import {
  isRunning,
  quoteFrom,
  shownDocuments,
  targetOf,
  type Conversation,
  type Turn,
} from '../../lib/conversation';
import type { Connection, DatabaseState, Rating } from '../../lib/reader-types';
import { uiIcon } from '../../lib/ui/react';
import { go } from '../../lib/use-route';
import './Ask.css';

const steps = [
  { id: 'understand', label: '앞 대화에 이어 질문 풀기' },
  { id: 'search', label: '문서 찾기' },
  { id: 'write', label: '답 쓰기' },
  { id: 'check', label: '인용한 글을 원문과 대조하기' },
];

export interface AskProps {
  talk: Conversation;
  draft: { text: string; turn: number };
  database: DatabaseState | null;
  connection: Connection | null;
  pastOpen: boolean;
  onShowPast: () => void;
  onAsk: (question: string, widen?: Turn) => void;
  onRate: (question_id: string, rating: Rating) => void;
  onNew: () => void;
  openId: number | null;
  onOpen: (target: PassageTarget) => void;
}

export function Ask(props: AskProps) {
  const { talk, draft, database, connection, pastOpen, onShowPast, onAsk, onNew } = props;
  const noData = database !== null && database.database_version === null;
  const last = talk.turns.at(-1);
  const end = useRef<HTMLElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'start' });
  }, [last?.key, last?.found.length, last?.answer, last?.error]);

  const box = (
    <AskBox
      key={draft.turn}
      draft={draft.text}
      placeholder={talk.turns.length ? '이어서 물어보세요' : '예: 가나다 주택 설계비는 얼마였나요?'}
      busy={isRunning(talk)}
      disabled={noData}
      onAsk={(q) => onAsk(q)}
    />
  );
  const notices = (
    <>
      {noData && (
        <Banner closable="false" type="warn" action="자료 받기" onAction={() => go('start')}>
          이 PC에 받은 자료가 아직 없습니다.
        </Banner>
      )}
      {connection?.file_server === false && !noData && (
        <Banner
          type="warn"
          hasAction="false"
          detail={`이 PC에 받아 둔 ${database?.read_up_to ?? ''}까지의 자료로 계속 물을 수 있습니다.`}
        >
          파일 서버에 연결할 수 없습니다.
        </Banner>
      )}
    </>
  );
  return (
    <div className="kt-ask">
      <h1 className="ui-vh">묻기</h1>
      <div className="kt-ask__tools">
        {!pastOpen && (
          <Button
            variant="ghost"
            size="s"
            icon="start"
            iconContent={uiIcon('panel-left')}
            onClick={onShowPast}
          >
            지난 대화
          </Button>
        )}
        {talk.turns.length > 0 && (
          <Button
            variant="secondary"
            className="kt-ask__new"
            size="s"
            icon="start"
            iconContent={uiIcon('plus')}
            onClick={onNew}
          >
            새 대화
          </Button>
        )}
      </div>
      {talk.turns.length === 0 ? (
        <div className="kt-ask__start">
          <div className="kt-ask__column">
            {notices}
            {box}
          </div>
        </div>
      ) : (
        <>
          <div className="kt-ask__talk">
            <div className="kt-ask__column">
              {talk.turns.map((t) => (
                <TurnView key={t.key} turn={t} ref={t === last ? end : undefined} {...props} />
              ))}
            </div>
          </div>
          <div className="kt-ask__column">
            {notices}
            {box}
          </div>
        </>
      )}
    </div>
  );
}

function TurnView({
  turn,
  ref,
  talk,
  openId,
  onOpen,
  onAsk,
  onRate,
}: AskProps & { turn: Turn; ref?: React.Ref<HTMLElement> }) {
  const { answer, error, found } = turn;
  const busy = isRunning(talk);
  const { kind, documents } = shownDocuments(turn);
  const open = (doc_id: number) => onOpen(targetOf(doc_id, found, quoteFrom(doc_id, answer)));
  const again = (
    <Button variant="secondary" size="s" disabled={busy} onClick={() => onAsk(turn.question)}>
      다시 묻기
    </Button>
  );
  return (
    <section className="kt-turn" ref={ref}>
      <h2 className="ui-edit-prompt">
        <span className="ui-edit-prompt__bubble">{turn.question}</span>
      </h2>
      {turn.widened && <p className="kt-turn__note">비슷한 다른 낱말까지 넣은 질문입니다.</p>}
      {turn.standalone && <p className="kt-turn__note">이렇게 찾았습니다: {turn.standalone}</p>}

      <div className="kt-turn__answer" aria-live="polite">
        {!answer && !error && <Waiting turn={turn} followUp={talk.turns[0] !== turn} />}
        {error && (
          <Say text="답을 받지 못했습니다." note={error}>
            {again}
          </Say>
        )}
        {answer?.status === 'answered' && (
          <AnswerView
            sentences={answer.sentences}
            onCite={(c) => {
              const source = answer.sources.find((s) => s.number === c.source);
              if (source) onOpen(targetOf(source.doc_id, found, c.quote));
            }}
          />
        )}
        {answer?.status === 'not_in_passages' && (
          <Say
            text="자료에서 답을 찾지 못했습니다."
            note={found.length ? '가까운 문서는 찾았지만 답이 들어 있지 않습니다.' : undefined}
          >
            {answer.can_widen && (
              <Button
                variant="secondary"
                size="s"
                disabled={busy}
                onClick={() => onAsk(turn.question, turn)}
              >
                다른 낱말로 다시 찾기
              </Button>
            )}
          </Say>
        )}
        {answer?.status === 'no_match' && (
          <Say
            text="맞는 문서를 찾지 못했습니다."
            note="프로젝트 이름이나 다른 낱말을 넣어 다시 물어보세요."
          />
        )}
        {answer?.status === 'ai_late' && (
          <Say text="30초 안에 답을 쓰지 못했습니다." note="찾은 문서는 아래에서 볼 수 있습니다.">
            {again}
          </Say>
        )}
        {answer?.status === 'ai_failed' &&
          (turn.signedOut ? (
            <Say
              text="이 PC에서 AI에 로그인되어 있지 않아 답을 쓰지 못했습니다."
              note="Claude Code나 Codex를 열어 로그인한 다음 다시 물어보세요."
            >
              {again}
            </Say>
          ) : (
            <Say text="답을 쓰지 못했습니다." note="찾은 문서는 아래에서 볼 수 있습니다.">
              {again}
            </Say>
          ))}
      </div>

      {documents.length > 0 && (
        <DocumentList
          heading={kind === 'sources' ? '출처' : '찾은 문서'}
          documents={documents.slice(0, 10)}
          openId={openId}
          onOpen={open}
        />
      )}
      {answer && ['answered', 'not_in_passages', 'no_match'].includes(answer.status) && (
        <div className="kt-turn__rating">
          {turn.rating ? (
            <span className="ui-quiet">
              {turn.rating === 'good' ? '좋은 답으로 평가했습니다.' : '나쁜 답으로 평가했습니다.'}
            </span>
          ) : (
            <>
              <Button
                variant="ghost"
                size="s"
                icon="start"
                iconContent={uiIcon('thumb-up')}
                onClick={() => onRate(answer.question_id, 'good')}
              >
                좋은 답
              </Button>
              <Button
                variant="ghost"
                size="s"
                icon="start"
                iconContent={uiIcon('thumb-down')}
                onClick={() => onRate(answer.question_id, 'bad')}
              >
                나쁜 답
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** What is said in place of an answer, and the one thing to do about it. */
function Say({
  text,
  note,
  children,
}: {
  text: string;
  note?: string | undefined;
  children?: React.ReactNode;
}) {
  return (
    <div className="kt-turn__say">
      <p>{text}</p>
      {note && <p className="ui-quiet">{note}</p>}
      {children}
    </div>
  );
}

function Waiting({ turn, followUp }: { turn: Turn; followUp: boolean }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="kt-turn__wait">
      <StepList
        label="답을 만드는 순서"
        steps={followUp && !turn.widened ? steps : steps.slice(1)}
        current={turn.step}
      />
      <span className="ui-quiet ui-tabular" aria-hidden="true">
        {seconds}초
      </span>
    </div>
  );
}
