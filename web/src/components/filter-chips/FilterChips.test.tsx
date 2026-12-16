import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { FilterChips } from './FilterChips';

const kinds = ['평면', '단면', '입면', '배치', '상세'];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui is the hook of UI.init; which chips are on is React state here.
  expect(
    matchRegistry(
      'filter-chips',
      (p) => <FilterChips {...p} aria-label="도면 종류" options={kinds} defaultValue={['평면']} />,
      { ignoreData: ['ui'] },
    ),
  ).toEqual([]);
});

test('a chip that is on is pressed, and the clear button shows only then', () => {
  const none = renderToStaticMarkup(<FilterChips aria-label="종류" options={kinds} />);
  expect(none).toMatch(/class="ui-filter-chips__clear" hidden=""/);
  const one = renderToStaticMarkup(
    <FilterChips aria-label="종류" options={kinds} value={['단면']} />,
  );
  expect(one).toMatch(
    /data-value="단면"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-value="단면"/,
  );
  expect(one).not.toContain('hidden=""');
});
