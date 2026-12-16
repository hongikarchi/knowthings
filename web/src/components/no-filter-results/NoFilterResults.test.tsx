import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { Button } from '../button/Button';
import { NoFilterResults } from './NoFilterResults';

const sample = (p: Record<string, any>) => (
  <NoFilterResults
    {...p}
    activeFilters={['단면', 'A3']}
    action={
      <Button variant="secondary" size="s">
        거르기 지우기
      </Button>
    }
  >
    맞는 도면이 없습니다
  </NoFilterResults>
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('no-filter-results', sample)).toEqual([]);
});

test('every variant is the registry markup: line, the filters that are on, action', () => {
  for (const v of registryVariants('no-filter-results'))
    expect(normalizeMarkup(renderToStaticMarkup(sample(v.changed)))).toBe(normalizeMarkup(v.html));
});

test('without filters there is no note', () => {
  expect(renderToStaticMarkup(<NoFilterResults>없음</NoFilterResults>)).not.toContain(
    'ui-empty-state__note',
  );
});
