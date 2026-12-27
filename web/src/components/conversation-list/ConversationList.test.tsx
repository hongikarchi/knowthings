import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { conversation, emptyConversation, type Conversation } from '../../lib/conversation';
import { ConversationList } from './ConversationList';

const logged = [
  { conversation_id: 'c1', title: '얼마?', last: '2026-12-14T14:10:00+09:00', count: 2 },
];
const html = (talk: Conversation, past = logged) =>
  renderToStaticMarkup(
    <ConversationList talk={talk} logged={past} shown={true} onOpen={() => {}} />,
  );

test('a conversation without its first answer is listed first, as the one now open', () => {
  const asked = conversation(emptyConversation, { type: 'asked', key: 'a', question: '언제?' });
  expect(html(asked)).toMatch(/aria-current[\s\S]*언제\?[\s\S]*답을 쓰는 중[\s\S]*얼마\?/);
  const failed = conversation(asked, { type: 'failed', key: 'a', error: '연결 안 됨' });
  expect(html(failed)).toContain('방금 물음');
});

test('an open conversation that is in the log is not listed twice', () => {
  const list = html({ id: 'c1', turns: [] });
  expect(list.match(/<li/g)).toHaveLength(1);
  expect(list).toMatch(/aria-current[\s\S]*2026-12-14 · 질문 2개/);
});

test('without conversations there is no list', () => {
  expect(html(emptyConversation, [])).toBe('');
});
