import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import '../../lib/ui/topics/ai.css';
import { AnswerView } from '../../components/answer-view/AnswerView';
import { AskBox } from '../../components/ask-box/AskBox';
import { Banner } from '../../components/banner/Banner';
import { Button } from '../../components/button/Button';
import {
  MaterialPanel,
  materialLabel,
  type Material,
} from '../../components/material-panel/MaterialPanel';
import { OfficeLogo } from '../../components/office-logo/OfficeLogo';
import { Spinner } from '../../components/spinner/Spinner';
import { StepList } from '../../components/step-list/StepList';
import { Workspace } from '../../components/workspace/Workspace';
import {
  isRunning,
  citationFrom,
  citedTarget,
  shownDocuments,
  targetOf,
  type Conversation,
  type PassageTarget,
  type Turn,
} from '../../lib/conversation';
import { readerApi } from '../../lib/reader-api';
import type { Connection, DatabaseState, Rating } from '../../lib/reader-types';
import { uiIcon } from '../../lib/ui/react';
import { go } from '../../lib/use-route';
import { useTarget } from '../../lib/use-target';
import { cutWords } from '../../lib/words';
import './Ask.css';

const waits = { data: '자료의 첫 부분 받기', model: '검색 준비 기다리기' };
const steps = [
  { id: 'understand', label: '앞 질문과 이어서 이해하기' },
  { id: 'search', label: '문서 찾기' },
  { id: 'write', label: '답 쓰기' },
  { id: 'check', label: '옮겨 쓴 문장이 원문과 같은지 확인하기' },
];

export interface AskProps {
  talk: Conversation;
  draft: { text: string; turn: number };
  database: DatabaseState | null;
  connection: Connection | null;
  onAsk: (question: string, widen?: Turn) => void;
  onRate: (question_id: string, rating: Rating) => void;
}

/** Whether the answer, or a first sentence of it, is on the screen. */
const isOut = (turn: Turn): boolean => !!turn.answer || !!turn.written?.sentences.length;

/** The documents of a question for the right column: its sources, or what the search found. At most 10 are shown. */
function materialOf(turn: Turn): Material {
  const { kind, documents } = shownDocuments(turn);
  return {
    question: turn.question,
    kind: kind === 'sources' ? '출처' : '찾은 문서',
    documents: documents.slice(0, 10),
    searching: !turn.answer && !turn.error && !documents.length,
  };
}

export function Ask(props: AskProps) {
  const { talk, draft, database, connection, onAsk, onRate } = props;
  const noData = database !== null && database.database_version === null;
  const last = talk.turns.at(-1);
  const end = useRef<HTMLElement>(null);
  /** The question the right column follows, the newest when none was picked, and the document open in it. */
  const [picked, setPicked] = useState<string | null>(null);
  const { target, request, open } = useTarget();
  const followed = talk.turns.find((t) => t.key === picked) ?? last;
  const pick = (key: string, next: PassageTarget | null) => {
    setPicked(key);
    open(next);
  };
  const ask = (question: string, widen?: Turn) => {
    setPicked(null);
    onAsk(question, widen);
  };
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'start' });
    // not while more of an answer comes: the person is reading it
  }, [
    last?.key,
    last?.found.length,
    last && isOut(last),
    !last?.draft,
    last?.error,
    connection?.file_server,
  ]);

  const box = (
    <AskBox
      key={draft.turn}
      draft={draft.text}
      placeholder={talk.turns.length ? '이어서 물어보세요' : '예: 가나다 주택 설계비는 얼마였나요?'}
      busy={isRunning(talk)}
      disabled={noData}
      oneLine={!talk.turns.length}
      onBegin={() => {
        // only a head start: a question starts the program itself
        void readerApi.prepare_answer(talk.id ? { conversation_id: talk.id } : {}).catch(() => {});
      }}
      onAsk={(q) => ask(q)}
    />
  );
  const notices = (
    <>
      {noData && (
        <Banner closable="false" type="warn" action="자료 받기" onAction={() => go('start')}>
          이 PC에 알것 자료가 아직 없습니다. 먼저 받아야 물어볼 수 있습니다.
        </Banner>
      )}
      {connection?.file_server === false && !noData && (
        <Banner
          type="warn"
          hasAction="false"
          detail={
            database?.partial &&
            '자료를 다 받을 때까지는 연결되어 있어야 답할 수 있습니다. 연결되면 저절로 이어집니다.'
          }
        >
          사무실 네트워크에 연결해 주세요.
        </Banner>
      )}
      {connection?.file_server !== false && database?.partial && database.progress && (
        <Banner hasAction="false" detail="지금도 물어볼 수 있습니다. 답이 조금 더 걸립니다.">
          자료를 받는 중입니다({database.progress.percent}%).
        </Banner>
      )}
      {database?.problem && (
        <Banner
          type="warn"
          hasAction="false"
          detail={
            database.partial
              ? '그동안에도 물어볼 수 있습니다. 사무실 네트워크에 연결되어 있어야 합니다.'
              : '그동안에도 물어볼 수 있습니다.'
          }
        >
          {database.problem.message}
        </Banner>
      )}
    </>
  );
  return (
    <Workspace
      request={request}
      label={followed ? materialLabel(materialOf(followed)) : ''}
      material={
        followed &&
        ((close) => (
          <MaterialPanel
            material={materialOf(followed)}
            target={followed.key === picked ? target : null}
            onOpen={(doc_id) =>
              pick(
                followed.key,
                targetOf(
                  doc_id,
                  followed.found,
                  citationFrom(doc_id, followed.answer ?? followed.written),
                  (followed.answer ?? followed.written)?.database_version,
                ),
              )
            }
            onBack={() => pick(followed.key, null)}
            onClose={close}
            load={readerApi.get_document}
            open={readerApi.open_file}
          />
        ))
      }
    >
      <div className="kt-ask">
        <h1 className="ui-vh">묻기</h1>
        {talk.turns.length === 0 ? (
          <div className="kt-ask__start">
            <OfficeLogo />
            <div className="kt-ask__column">
              {box}
              {notices}
            </div>
          </div>
        ) : (
          <>
            <div className="kt-ask__talk">
              <div className="kt-ask__column">
                {talk.turns.map((t) => (
                  <TurnView
                    key={t.key}
                    ref={t === last ? end : undefined}
                    turn={t}
                    followUp={t !== talk.turns[0]}
                    busy={isRunning(talk)}
                    followed={t === followed}
                    onPick={(next) => pick(t.key, next)}
                    onAsk={ask}
                    onRate={onRate}
                  />
                ))}
              </div>
            </div>
            <div className="kt-ask__box">
              <div className="kt-ask__column">
                {notices}
                {box}
              </div>
            </div>
          </>
        )}
      </div>
    </Workspace>
  );
}

interface TurnViewProps {
  turn: Turn;
  ref?: Ref<HTMLElement> | undefined;
  followUp: boolean;
  busy: boolean;
  /** The right column shows this question's documents. */
  followed: boolean;
  /** Shows the question's documents in the right column, or one of them. */
  onPick: (target: PassageTarget | null) => void;
  onAsk: (question: string, widen?: Turn) => void;
  onRate: (question_id: string, rating: Rating) => void;
}

function TurnView({ turn, ref, followUp, busy, followed, onPick, onAsk, onRate }: TurnViewProps) {
  const { answer, error, found } = turn;
  const text = answer ?? turn.written;
  const out = isOut(turn);
  const writing = !answer && !error;
  const material = materialOf(turn);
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
      {turn.widened && <p className="kt-turn__note">비슷한 말까지 넣어 다시 찾습니다.</p>}
      {turn.standalone && (
        <p className="kt-turn__note">이 질문으로 찾았습니다: {turn.standalone}</p>
      )}

      <div className="kt-turn__answer" aria-live="polite">
        {writing && !out && <Waiting turn={turn} followUp={followUp} />}
        {turn.draft && out && (
          <p className="kt-turn__draft">
            검색 준비가 끝나지 않아 같은 낱말이 든 문서만 찾아 답했습니다.
            {turn.draft === 'replaced' && ' 준비되면 다시 찾아 이 답을 바꿉니다.'}
          </p>
        )}
        {(writing || !!text?.sentences.length) && (
          <AnswerView
            // the answer that takes the place of one found by words alone is there at once
            key={turn.draft ? 'draft' : 'answer'}
            sentences={text?.sentences ?? []}
            writing={writing}
            onCite={(c) => {
              const cited = text && citedTarget(c, text, found);
              if (cited) onPick(cited);
            }}
          />
        )}
        {error && (
          <Say text={out ? '답을 끝까지 받지 못했습니다.' : '답을 받지 못했습니다.'} note={error}>
            {again}
          </Say>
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
                비슷한 말로 다시 찾기
              </Button>
            )}
          </Say>
        )}
        {answer?.status === 'no_match' && (
          <Say
            text="맞는 문서를 찾지 못했습니다."
            note="프로젝트 이름을 넣거나 다른 말로 다시 물어보세요."
          />
        )}
        {answer?.status === 'ai_late' && (
          <Say
            text={
              answer.sentences.length ? cutWords.ai_late! : '30초 안에 답이 나오지 않아 멈췄습니다.'
            }
            note="찾은 문서는 열어 볼 수 있습니다."
          >
            {again}
          </Say>
        )}
        {answer?.status === 'ai_failed' &&
          (turn.signedOut && !answer.sentences.length ? (
            <Say
              text="이 PC에서 AI에 로그인되어 있지 않아 답을 쓰지 못했습니다."
              note="이 PC의 Claude Code나 Codex 프로그램을 열어 로그인한 다음 다시 물어보세요."
            >
              {again}
            </Say>
          ) : (
            <Say
              text={answer.sentences.length ? cutWords.ai_failed! : '답을 쓰지 못했습니다.'}
              note="찾은 문서는 열어 볼 수 있습니다."
            >
              {again}
            </Say>
          ))}
      </div>

      <div className="kt-turn__foot">
        {material.documents.length > 0 && (
          <Button
            variant="ghost"
            size="s"
            icon="start"
            iconContent={uiIcon('file-text')}
            aria-pressed={followed}
            onClick={() => onPick(null)}
          >
            {materialLabel(material)}
          </Button>
        )}
        {writing && out && (
          <Spinner size="s" label="true">
            답 쓰는 중
          </Spinner>
        )}
        {answer &&
          turn.draft !== 'replaced' &&
          ['answered', 'not_in_passages', 'no_match'].includes(answer.status) && (
            <>
              {turn.rating ? (
                <span className="ui-quiet">
                  {turn.rating === 'good'
                    ? '좋은 답으로 평가했습니다.'
                    : '나쁜 답으로 평가했습니다.'}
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
            </>
          )}
      </div>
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
  children?: ReactNode;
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
        steps={[
          ...(turn.waitedFor ? [{ id: 'wait', label: waits[turn.waitedFor] }] : []),
          ...(followUp && !turn.widened ? steps : steps.slice(1)),
        ]}
        current={turn.step}
      />
      <span className="ui-quiet ui-tabular" aria-hidden="true">
        {seconds}초
      </span>
    </div>
  );
}
