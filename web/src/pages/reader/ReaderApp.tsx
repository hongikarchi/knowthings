import { lazy, Suspense, useEffect, useReducer, useState } from 'react';
import { Banner } from '../../components/banner/Banner';
import { ConversationList } from '../../components/conversation-list/ConversationList';
import { ProgramFrame } from '../../components/program-frame/ProgramFrame';
import { askQuestion } from '../../lib/ask';
import { conversation, emptyConversation, type Turn } from '../../lib/conversation';
import { readerApi } from '../../lib/reader-api';
import { listenToShell, type ShellState } from '../../lib/reader-shell';
import type { Rating } from '../../lib/reader-types';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import { go, useRoute } from '../../lib/use-route';
import { useStored } from '../../lib/use-stored';
import { archiveNote } from '../../lib/words';
import { Ask } from './Ask';
import { FirstStart } from './FirstStart';
import { Guide } from './Guide';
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

/** The reader: its menu, and what must outlive a change of screen, such as the conversation. */
export function ReaderApp() {
  const [place = 'ask', id] = useRoute();
  const [shell, setShell] = useState<ShellState | null>(null);
  useEffect(() => listenToShell(setShell), []);
  const [guideSeen, setGuideSeen] = useStored<boolean>('reader.guide-seen', false);
  const [talk, dispatch] = useReducer(conversation, emptyConversation);
  const [draft, setDraft] = useState({ text: '', turn: 0 });

  const { data: database, reload: checkDatabase, error } = useLoaded(readerApi.get_database, []);
  const { data: connection, reload: checkConnection } = useLoaded(readerApi.get_connection, []);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const copy = setInterval(checkDatabase, 3000);
    const server = setInterval(checkConnection, 30000);
    window.addEventListener('focus', checkConnection);
    return () => {
      clearInterval(copy);
      clearInterval(server);
      window.removeEventListener('focus', checkConnection);
    };
  }, [checkDatabase, checkConnection]);
  const refresh = () => {
    checkDatabase();
    checkConnection();
  };
  const past = useLoaded(async () => {
    const { person } = await readerApi.get_settings();
    const { conversations } = await readerApi.list_conversations();
    return { person, talks: conversations };
  }, []);

  const ask = async (question: string, widen?: Turn) => {
    const logged = await askQuestion(readerApi, dispatch, {
      question,
      conversation_id: talk.id,
      widen,
      connection,
    });
    if (logged) past.reload();
  };
  const rate = (question_id: string, rating: Rating) =>
    readerApi.update_answer({ question_id, rating }).then(
      () => dispatch({ type: 'rated', question_id, rating }),
      (e) => setNotice(errorWords(e)),
    );
  const openPast = (conversation_id: string) =>
    readerApi.get_conversation({ conversation_id }).then(
      ({ entries }) => dispatch({ type: 'opened', entries }),
      (e) => {
        setNotice(errorWords(e));
        past.reload();
      },
    );
  const startNew = (text = '') => {
    dispatch({ type: 'closed' });
    setDraft((d) => ({ text, turn: d.turn + 1 }));
    go('ask');
  };

  // First in both returns, so that it stays as it is when the first start takes the place of Ask. Anew for another
  // place, whose first field would else take the focus from it.
  const guide = (
    <Guide key={place} open={!guideSeen} tray={!!shell} onClose={() => setGuideSeen(true)} />
  );
  if (place === 'start' || (place === 'ask' && past.data?.person === ''))
    return (
      <>
        {guide}
        <FirstStart
          onDone={() => {
            refresh();
            past.reload();
            go('ask');
          }}
        />
      </>
    );

  const current = places.includes(place) ? place : 'ask';
  return (
    <>
      {guide}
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
            percent: database?.progress?.percent ?? null,
            partial: !!database?.partial,
            serverDown: connection?.file_server === false,
          }),
          onSettings: () => go('settings'),
        }}
        list={(close) => (
          <ConversationList
            talk={talk}
            logged={past.data?.talks ?? []}
            shown={current === 'ask'}
            onOpen={(conversation_id) => {
              close();
              // the open conversation goes on as it is, with the documents its questions found
              if (conversation_id) openPast(conversation_id);
              go('ask');
            }}
          />
        )}
      >
        {(error || notice) && (
          <Banner type="warn" hasAction="false" onDismiss={() => setNotice(null)}>
            {error ?? notice}
          </Banner>
        )}
        {current === 'ask' && (
          <Ask
            talk={talk}
            draft={draft}
            database={database}
            connection={connection}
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
          <Settings
            shell={shell}
            connection={connection}
            database={database}
            onSaved={() => {
              refresh();
              past.reload();
              dispatch({ type: 'closed' });
            }}
          />
        )}
      </ProgramFrame>
      {DevSwitch && (
        <Suspense>
          <DevSwitch onChange={refresh} />
        </Suspense>
      )}
    </>
  );
}
