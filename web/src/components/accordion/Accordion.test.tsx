import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Accordion } from './Accordion';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('accordion', (p) => (
      <Accordion header="제출물" {...p}>
        패널 2장, 설명서 1부.
      </Accordion>
    )),
  ).toEqual([]);
});

test('the header is the summary and the panel opens with expanded', () => {
  const closed = renderToStaticMarkup(<Accordion header="제출물">속</Accordion>);
  expect(closed).toContain(
    '<details><summary>제출물</summary><div class="ui-accordion__panel">속</div>',
  );
  expect(renderToStaticMarkup(<Accordion defaultExpanded="true" header="제출물" />)).toContain(
    '<details open="">',
  );
});
