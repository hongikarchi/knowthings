import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Chip } from './Chip';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-toggle is the registry's hook for UI.init (it flips aria-pressed); in React the press is the chip's state.
  expect(
    matchRegistry('chip', (p) => <Chip {...p}>평면</Chip>, { ignoreData: ['toggle'] }),
  ).toEqual([]);
});

test('a filter chip is a toggle; an input chip has a remove button named after its label', () => {
  expect(renderToStaticMarkup(<Chip selected="true">평면</Chip>)).toContain('aria-pressed="true"');
  const input = renderToStaticMarkup(<Chip type="input">2026</Chip>);
  expect(input).toMatch(/^<span class="ui-chip"/);
  expect(input).toContain('class="ui-chip__remove" aria-label="2026 지우기"');
});
