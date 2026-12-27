import { expect, test } from 'vitest';
import { sampleReader } from './reader';

test('the past conversations come newest first, each with the number of its questions', async () => {
  const { conversations } = await sampleReader.list_conversations();
  expect(conversations.map((c) => c.conversation_id)).toEqual(['sample-6', 'sample-4', 'sample-1']);
  expect(conversations[0]!.count).toBe(2);
});
