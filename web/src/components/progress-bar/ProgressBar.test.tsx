import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { ProgressBar } from './ProgressBar';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('progress-bar', (p) => (
      <ProgressBar value={60} {...p}>
        평면도.pdf
      </ProgressBar>
    )),
  ).toEqual([]);
});

test('a known value shows the number and fills the bar; an unknown one shows neither', () => {
  const known = renderToStaticMarkup(<ProgressBar value={60}>평면도.pdf</ProgressBar>);
  expect(known).toContain('60%</output>');
  expect(known).toMatch(/<progress max="100" value="60"/);
  const unknown = renderToStaticMarkup(<ProgressBar type="indeterminate">기다리는 중</ProgressBar>);
  expect(unknown).not.toContain('<output');
  expect(unknown).not.toMatch(/<progress[^>]*value=/);
});
