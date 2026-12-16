import { lazy, Suspense, useReducer, useState } from 'react';
import { Button } from '../../components/button/Button';
import { PassagePanel, type PassageTarget } from '../../components/passage-panel/PassagePanel';
import { ProgramFrame } from '../../components/program-frame/ProgramFrame';
import { SideNav, SideNavGroup, SideNavItem } from '../../components/side-nav/SideNav';
import { Spinner } from '../../components/spinner/Spinner';
import { Tag } from '../../components/tag/Tag';
import {
  conversation,
  emptyConversation,
  pastConversations,
  type Turn,
} from '../../lib/conversation';
import { readerApi } from '../../lib/reader-api';
import type { Rating } from '../../lib/reader-types';
import { uiIcon } from '../../lib/ui/react';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import { go, useRoute } from '../../lib/use-route';
import { dayOf } from '../../lib/words';
import { Ask } from './Ask';
import { FirstStart } from './FirstStart';
import { ProjectDetail } from './ProjectDetail';
import { Projects } from './Projects';
import { QuestionDetail } from './QuestionDetail';
import { Questions } from './Questions';
import { Settings } from './Settings';
import '../page.css';

const DevSwitch = import.meta.env.DEV
  ? lazy(() => import('../../components/dev-switch/DevSwitch'))
  : null;

const places = [
  { id: 'ask', label: '묻기' },
  { id: 'projects', label: '프로젝트' },
  { id: 'questions', label: '질문 기록' },
  { id: 'settings', label: '설정' },
];

/** The reader: its menu, and what must outlive a change of screen: the conversation and the open document. */
export function ReaderApp() {
  const [place = 'ask', id] = useRoute();
  const [talk, dispatch] = useReducer(conversation, emptyConversation);
  const [draft, setDraft] = useState({ text: '', turn: 0 });
  const [pastOpen, setPastOpen] = useState(false);
  const [target, setTarget] = useState<PassageTarget | null>(null);

  const state = useLoaded(
    () => Promise.all([readerApi.get_database(), readerApi.get_connection()]),
    [],
  );
  const [database, connection] = state.data ?? [];
  const past = useLoaded(async () => {
    const { person } = await readerApi.get_settings();
    return pastConversations((await readerApi.list_questions({ person })).entries);
  }, []);

  const ask = (question: string, widen?: Turn) => {
    const key = crypto.randomUUID();
    dispatch({ type: 'asked', key, question, widened: !!widen });
    readerApi
      .create_answer(
        {
          question,
          ...(talk.id ? { conversation_id: talk.id } : {}),
          ...(widen?.answer ? { widen: widen.answer.question_id } : {}),
        },
        (progress) => dispatch({ type: 'progress', key, progress }),
      )
      .then(
        async (answer) => {
          // the contract says only that no AI program could answer; whether one is signed in is asked for then
          const signedOut =
            answer.status === 'ai_failed' && !(await readerApi.get_connection()).ai_program;
          dispatch({ type: 'answered', key, answer, signedOut });
          past.reload();
        },
        (e: unknown) => dispatch({ type: 'failed', key, error: errorWords(e) }),
      );
  };
  const rate = (question_id: string, rating: Rating) =>
    readerApi
      .update_answer({ question_id, rating })
      .then(() => dispatch({ type: 'rated', question_id, rating }));
  const startNew = (text = '') => {
    dispatch({ type: 'closed' });
    setDraft((d) => ({ text, turn: d.turn + 1 }));
    setTarget(null);
    go('ask');
  };
  const show = (next: string) => {
    setTarget(null);
    go(next);
  };

  if (place === 'start')
    return (
      <FirstStart
        onDone={() => {
          state.reload();
          past.reload();
          go('ask');
        }}
      />
    );

  const current = places.some((p) => p.id === place) ? place : 'ask';
  const common = { openId: target?.doc_id ?? null, onOpen: setTarget };
  return (
    <ProgramFrame
      name="알것"
      places={places}
      place={current}
      onPlace={show}
      status={
        <>
          {database?.copying && (
            <Spinner size="s" label="true">
              새 자료를 받는 중
            </Spinner>
          )}
          {connection?.file_server === false && <Tag tone="warn">파일 서버에 연결 안 됨</Tag>}
          {database?.read_up_to && <span>{database.read_up_to}까지의 자료</span>}
          {DevSwitch && (
            <Suspense>
              <DevSwitch onChange={state.reload} />
            </Suspense>
          )}
        </>
      }
      sideLabel="지난 대화"
      side={
        current === 'ask' && pastOpen ? (
          <SideNav lines="two">
            <SideNavGroup
              label="지난 대화"
              action={
                <Button
                  variant="ghost"
                  size="s"
                  icon="only"
                  iconContent={uiIcon('panel-left')}
                  aria-label="지난 대화 접기"
                  title="지난 대화 접기"
                  onClick={() => setPastOpen(false)}
                />
              }
            >
              {past.data?.map((c) => (
                <SideNavItem
                  key={c.id}
                  current={c.id === talk.id}
                  meta={`${dayOf(c.last)} · 질문 ${c.entries.length}개`}
                  title={c.title}
                  onClick={() => {
                    setTarget(null);
                    dispatch({ type: 'opened', entries: c.entries });
                  }}
                >
                  {c.title}
                </SideNavItem>
              ))}
            </SideNavGroup>
          </SideNav>
        ) : undefined
      }
      panel={
        target && (
          <PassagePanel
            target={target}
            load={readerApi.get_document}
            open={readerApi.open_file}
            onClose={() => setTarget(null)}
          />
        )
      }
      onClosePanel={() => setTarget(null)}
    >
      {current === 'ask' && (
        <Ask
          {...common}
          talk={talk}
          draft={draft}
          database={database ?? null}
          connection={connection ?? null}
          pastOpen={pastOpen}
          onShowPast={() => setPastOpen(true)}
          onAsk={ask}
          onRate={rate}
          onNew={() => startNew()}
        />
      )}
      {current === 'projects' &&
        (id ? (
          <ProjectDetail {...common} id={Number(id)} onAsk={(name) => startNew(`${name} `)} />
        ) : (
          <Projects />
        ))}
      {current === 'questions' &&
        (id ? <QuestionDetail {...common} id={id} onAskAgain={startNew} /> : <Questions />)}
      {current === 'settings' && <Settings connection={connection ?? null} onSaved={past.reload} />}
    </ProgramFrame>
  );
}
