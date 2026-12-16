import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, normalizeMarkup } from '../../lib/catalog/markup';
import { SegmentedControl, type Segment } from './SegmentedControl';

const views: Segment[] = [
  { value: 'list', label: '목록' },
  { value: 'grid', label: '격자' },
  { value: 'map', label: '지도' },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="radios" is the hook of UI.init; the choice is React state here (ADR-005, "Behaviour").
  expect(
    matchRegistry(
      'segmented-control',
      (p) => <SegmentedControl options={views} aria-label="보기" {...p} />,
      { ignoreData: ['ui'] },
    ),
  ).toEqual([]);
});

test('the markup is the registry control, but its hook', () => {
  for (const v of registryVariants('segmented-control')) {
    const want = v.html.replace(' data-ui="radios"', '');
    const got = renderToStaticMarkup(
      <SegmentedControl options={views} aria-label="보기" {...v.changed} />,
    );
    expect(normalizeMarkup(got)).toBe(normalizeMarkup(want));
  }
});

test('a chosen value is checked and reached by Tab', () => {
  const html = renderToStaticMarkup(<SegmentedControl options={views} defaultValue="grid" />);
  expect(html).toMatch(/aria-checked="true" tabindex="0">격자</);
  expect(html).toMatch(/aria-checked="false" tabindex="-1">목록</);
});
