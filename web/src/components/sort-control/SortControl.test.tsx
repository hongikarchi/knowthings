import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { SortControl } from './SortControl';

const sorts = [
  { value: 'recent', label: '최신순' },
  { value: 'name', label: '이름순' },
  { value: 'code', label: '번호순' },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui ("menu sort-control" while closed) is the hook of UI.init; opening is React state here.
  expect(
    matchRegistry('sort-control', (p) => <SortControl {...p} options={sorts} value="recent" />, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test('the button shows the current order, and the menu marks it', () => {
  const html = renderToStaticMarkup(<SortControl options={sorts} defaultValue="name" />);
  expect(html).toContain('data-value="name"');
  expect(html).toMatch(/ui-sort-control__value">이름순</);
  expect(html).toMatch(/aria-checked="true" data-value="name"/);
});
