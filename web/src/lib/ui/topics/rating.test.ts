import { expect, test } from 'vitest';
import { UI } from '../ui';
import '../icons';

// the registry's own renders; behaviours are not wired here
UI.part ??= () => {};
const { rating } = await import('./rating');

const item = (topic: { items: { id: string }[] }, id: string) =>
  topic.items.find((it) => it.id === id) as unknown as {
    render: (p: Record<string, string>) => string;
    stage?: (p: Record<string, string>) => string;
  };

test("a review card's helpful button reads its count with its words", () => {
  const html = item(rating, 'review-card').render({ layout: 'full' });
  expect(html).toContain(
    `도움이 됨<span class="ui-review-card__count">${UI.countWords(3)}</span></button>`,
  );
});

test('a rating display is one picture of the score, named in words', () => {
  const display = item(rating, 'rating-display');
  expect(display.render({ layout: 'inline' })).toMatch(
    /^<span [^>]*role="img" aria-label="5점 중 4\.6점, 리뷰 128개">/,
  );
  // with only the stars shown, the name holds no count
  expect(display.render({ layout: 'stars' })).toContain('aria-label="5점 중 4.6점"');
});

test('a distribution row is read as its star count and its reviews', () => {
  const html = item(rating, 'rating-distribution').render({ summary: 'true' });
  expect(html).toContain(`<span class="ui-rating-distribution__n">${UI.countWords(5, '별 5개,')}`);
  expect(html).toContain(
    `<span class="ui-rating-distribution__c">${UI.countWords(82, '리뷰 82개')}</span>`,
  );
  // the large average beside the display is not read twice
  expect(html).toContain('<b aria-hidden="true">4.4</b>');
});

test('the stars-only display is a layout of its own: the catalogue names it, it is listed for the Figma export', () => {
  const display = rating.items.find((it) => it.id === 'rating-display')!;
  expect(display.labels?.['layout.stars']).toBe('별만');
  // the export makes a Figma variant of every value in props (Layout=Stars in public/figma/components.json)
  expect(display.props?.layout).toContain('stars');
  // only the stars are drawn: no score or count hidden behind them
  const html = item(rating, 'rating-display').render({ layout: 'stars' });
  expect(html).not.toContain('ui-rating-display__score');
  expect(html).not.toContain('ui-rating-display__count');
});
