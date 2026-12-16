import { lazy, Suspense, useReducer, useState } from 'react';
import { ProgramFrame } from '../../components/program-frame/ProgramFrame';
import { SideNavGroup, SideNavItem } from '../../components/side-nav/SideNav';
import { conversation, emptyConversation, isRunning, type Turn } from '../../lib/conversation';
import { readerApi } from '../../lib/reader-api';
import type { Rating } from '../../lib/reader-types';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import { go, useRoute } from '../../lib/use-route';
import { archiveNote, dayOf } from '../../lib/words';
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

const places = ['ask', 'projects', 'questions', 'settings'];

/** The reader: its menu, and what must outlive a change of screen: the conversation and the open document. */
export function ReaderApp() {
  const [place = 'ask', id] = useRoute();
  const [talk, dispatch] = useReducer(conversation, emptyConversation);
  const [draft, setDraft] = useState({ text: '', turn: 0 });

  const state = useLoaded(
    () => Promise.all([readerApi.get_database(), readerApi.get_connection()]),
    [],
  );
  const [database, connection] = state.data ?? [];
  const past = useLoaded(async () => {
    const { person } = await readerApi.get_settings();
    const { conversations } = await readerApi.list_conversations();
    return { person, talks: conversations };
  }, []);

  const ask = (question: string, widen?: Turn) => {
    const key = crypto.randomUUID();
    dispatch({ type: 'asked', key, question, widened: !!widen });
    readerApi
      .create_answer(
        {
          request_id: key,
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
    go('ask');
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

  // a conversation enters the log with its first answer; until then the list shows it from here, as the way back to it
  const talkId = talk.id ?? (talk.turns.length ? 'running' : null);
  const logged = past.data?.talks ?? [];
  const talks =
    talkId && !logged.some((c) => c.conversation_id === talkId)
      ? [{ conversation_id: talkId, title: talk.turns[0]!.question, last: '', count: 0 }, ...logged]
      : logged;
  const current = places.includes(place) ? place : 'ask';
  return (
    <>
      <ProgramFrame
        program="reader"
        items={[
          { id: 'new', label: '새 대화', icon: 'plus', onSelect: () => startNew() },
          { id: 'projects', label: '프로젝트', icon: 'folder', onSelect: () => go('projects') },
          {
            id: 'questions',
            label: '질문 기록',
            icon: 'history',
            onSelect: () => go('questions'),
          },
        ]}
        place={current !== 'ask' ? current : talk.turns.length ? '' : 'new'}
        foot={{
          person: past.data?.person,
          note: archiveNote({
            readUpTo: database?.read_up_to ?? null,
            copying: !!database?.copying,
            serverDown: connection?.file_server === false,
          }),
          onSettings: () => go('settings'),
        }}
        list={(close) =>
          talks.length > 0 && (
            <SideNavGroup label="지난 대화">
              {talks.map((c) => (
                <SideNavItem
                  key={c.conversation_id}
                  current={current === 'ask' && c.conversation_id === talkId}
                  meta={
                    c.count
                      ? `${dayOf(c.last)} · 질문 ${c.count}개`
                      : isRunning(talk)
                        ? '답을 쓰는 중'
                        : '방금 물음'
                  }
                  title={c.title}
                  onClick={() => {
                    close();
                    // the open conversation goes on as it is, with the documents its questions found
                    if (c.conversation_id !== talkId)
                      void readerApi
                        .get_conversation({ conversation_id: c.conversation_id })
                        .then(({ entries }) => dispatch({ type: 'opened', entries }), past.reload);
                    go('ask');
                  }}
                >
                  {c.title}
                </SideNavItem>
              ))}
            </SideNavGroup>
          )
        }
      >
        {current === 'ask' && (
          <Ask
            talk={talk}
            draft={draft}
            database={database ?? null}
            connection={connection ?? null}
            onAsk={ask}
            onRate={rate}
          />
        )}
        {current === 'projects' &&
          (id ? (
            <ProjectDetail id={Number(id)} onAsk={(name) => startNew(`${name} `)} />
          ) : (
            <Projects />
          ))}
        {current === 'questions' &&
          (id ? <QuestionDetail id={id} onAskAgain={startNew} /> : <Questions />)}
        {current === 'settings' && (
          <Settings connection={connection ?? null} onSaved={past.reload} />
        )}
      </ProgramFrame>
      {DevSwitch && (
        <Suspense>
          <DevSwitch onChange={state.reload} />
        </Suspense>
      )}
    </>
  );
}
