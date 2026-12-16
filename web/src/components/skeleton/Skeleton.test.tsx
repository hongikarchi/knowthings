import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Skeleton } from './Skeleton';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('skeleton', (p) => <Skeleton {...p} />)).toEqual([]);
});

test('a bone says it is loading unless it is told to keep quiet', () => {
  expect(renderToStaticMarkup(<Skeleton />)).toContain('aria-label="불러오는 중"');
  expect(
    renderToStaticMarkup(<Skeleton aria-hidden role={undefined} aria-label={undefined} />),
  ).toBe(
    '<span class="ui-skeleton" data-shape="text" data-motion="shimmer" aria-hidden="true"></span>',
  );
});
