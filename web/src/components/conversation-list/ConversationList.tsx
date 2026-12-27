import { isRunning, type Conversation } from '../../lib/conversation';
import type { ConversationSummary } from '../../lib/reader-types';
import { dayOf } from '../../lib/words';
import { SideNavGroup, SideNavItem } from '../side-nav/SideNav';

export interface ConversationListProps {
  /** The conversation now open. */
  talk: Conversation;
  /** The conversations in the log, newest first. */
  logged: ConversationSummary[];
  /** The Ask screen shows the open conversation. */
  shown: boolean;
  /** One was pressed; null is the one now open. */
  onOpen: (conversation_id: string | null) => void;
}

/** The past conversations in the side menu, and the one now open. */
export function ConversationList({ talk, logged, shown, onOpen }: ConversationListProps) {
  // a conversation enters the log with its first answer; until then the list shows it from here, as the way back to it
  const talkId = talk.id ?? (talk.turns.length ? 'running' : null);
  const talks =
    talkId && !logged.some((c) => c.conversation_id === talkId)
      ? [{ conversation_id: talkId, title: talk.turns[0]!.question, last: '', count: 0 }, ...logged]
      : logged;
  if (!talks.length) return null;
  return (
    <SideNavGroup label="지난 대화">
      {talks.map((c) => (
        <SideNavItem
          key={c.conversation_id}
          current={shown && c.conversation_id === talkId}
          meta={
            c.count
              ? `${dayOf(c.last)} · 질문 ${c.count}개`
              : isRunning(talk)
                ? '답을 쓰는 중'
                : '방금 물음'
          }
          title={c.title}
          onClick={() => onOpen(c.conversation_id === talkId ? null : c.conversation_id)}
        >
          {c.title}
        </SideNavItem>
      ))}
    </SideNavGroup>
  );
}
