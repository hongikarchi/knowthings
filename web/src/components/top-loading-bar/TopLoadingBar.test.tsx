import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { TopLoadingBar } from './TopLoadingBar';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws the bar in place; the live one is fixed to the top of the window.
  // data-ui: UI.init's start() and finish(); here the creeping is React state.
  expect(
    matchRegistry('top-loading-bar', (p) => <TopLoadingBar value={60} {...p} />, {
      ignoreData: ['static', 'ui'],
    }),
  ).toEqual([]);
});

test('how far it has come is --_at; done is the whole width', () => {
  expect(renderToStaticMarkup(<TopLoadingBar value={60} />)).toContain('--_at:60%');
  expect(renderToStaticMarkup(<TopLoadingBar />)).toContain('aria-valuenow="12"');
  expect(renderToStaticMarkup(<TopLoadingBar state="done" />)).toContain('--_at:100%');
});
