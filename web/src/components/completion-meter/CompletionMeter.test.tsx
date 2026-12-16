import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { CompletionMeter } from './CompletionMeter';

// The registry draws `some` as 3 of 5 and `all` as 5 of 5, named 오늘 할 일.
const sample = (p: Record<string, any>) => (
  <CompletionMeter {...p} done={p.state === 'all' ? 5 : 3} total={5}>
    오늘 할 일
  </CompletionMeter>
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('completion-meter', sample)).toEqual([]);
});

test('every variant is the registry markup', () => {
  // React writes the count's two numbers and the slash as separate text with comment marks between them.
  for (const v of registryVariants('completion-meter'))
    expect(normalizeMarkup(renderToStaticMarkup(sample(v.changed)).replace(/<!-- -->/g, ''))).toBe(
      normalizeMarkup(v.html),
    );
});

test('without a name only the count and the bar are drawn', () => {
  const html = renderToStaticMarkup(<CompletionMeter done={1} total={3} aria-label="패널 진행" />);
  expect(html).not.toContain('<b>');
  expect(html).toContain('aria-label="패널 진행"');
});

test('the state follows the numbers when it is not given', () => {
  expect(
    renderToStaticMarkup(
      <CompletionMeter done={2} total={2}>
        패널
      </CompletionMeter>,
    ),
  ).toContain('data-state="all"');
  expect(
    renderToStaticMarkup(
      <CompletionMeter done={1} total={2}>
        패널
      </CompletionMeter>,
    ),
  ).toContain('data-state="some"');
});
