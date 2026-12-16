import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, rootOf } from '../../lib/catalog/markup';
import { Divider } from './Divider';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws a vertical divider inside a demo row (span.demo-basics-row, with words between the lines), so
  // its root is that row; the divider itself is compared in the next test.
  expect(
    matchRegistry('divider', (p) => <Divider {...p}>또는</Divider>, {
      skip: ['orientation=vertical'],
    }),
  ).toEqual([]);
});

test('a vertical divider matches the first divider of the registry demo row', () => {
  const v = registryVariants('divider').find((x) => x.changed.orientation === 'vertical')!;
  const want = rootOf(v.html.slice(v.html.indexOf('<i class="ui-divider"')));
  expect(rootOf(renderToStaticMarkup(<Divider orientation="vertical" />))).toEqual(want);
});

test('a label divider shows its label as a separator', () => {
  expect(renderToStaticMarkup(<Divider type="label">프리셋</Divider>)).toBe(
    '<div class="ui-divider" data-orientation="horizontal" data-type="label" role="separator">프리셋</div>',
  );
});
