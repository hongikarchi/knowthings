import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';
import { AllDone } from './AllDone';

const sample = (p: Record<string, any>) => (
  <AllDone
    {...p}
    note="3개를 끝냈습니다"
    action={
      <Button variant="secondary" size="s" icon="start" iconContent={uiIcon('plus')}>
        할 일 더하기
      </Button>
    }
  >
    오늘 할 일을 모두 마쳤습니다
  </AllDone>
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('all-done', sample)).toEqual([]);
});

test('every variant is the registry markup: icon, line, note and action', () => {
  for (const v of registryVariants('all-done'))
    expect(normalizeMarkup(renderToStaticMarkup(sample(v.changed)))).toBe(normalizeMarkup(v.html));
});

test('without an action there is no action row, without a note no note', () => {
  const html = renderToStaticMarkup(<AllDone>끝</AllDone>);
  expect(html).not.toContain('ui-empty-state__action');
  expect(html).not.toContain('ui-empty-state__note');
});
