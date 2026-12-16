import { expect, test } from 'vitest';
import { UI } from '../ui';
import '../icons';

// the registry's own renders; behaviours are not wired here
UI.part ??= () => {};
const { loading } = await import('./loading');

const item = (topic: { items: { id: string }[] }, id: string) =>
  topic.items.find((it) => it.id === id) as unknown as {
    render: (p: Record<string, string>) => string;
    stage?: (p: Record<string, string>) => string;
  };

test('the optimistic like reads its count with its words', () => {
  const it = item(loading, 'optimistic-update');
  const html = (it.stage ?? it.render)({});
  expect(html).toContain(`좋아요<b>${UI.countWords(12)}</b></button>`);
});
