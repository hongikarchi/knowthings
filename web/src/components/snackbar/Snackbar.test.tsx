import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { Snackbar } from './Snackbar';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws the message in place; the live one sits in a region placed by feedback.css.
  expect(
    matchRegistry(
      'snackbar',
      (p) => (
        <Snackbar action="되돌리기" {...p}>
          도면 1장을 지웠습니다
        </Snackbar>
      ),
      { ignoreData: ['static'] },
    ),
  ).toEqual([]);
});

test('every variant is the registry markup, message and action', () => {
  for (const v of registryVariants('snackbar')) {
    const got = renderToStaticMarkup(
      <Snackbar action="되돌리기" hasAction={v.changed['has-action'] as 'false' | undefined}>
        도면 1장을 지웠습니다
      </Snackbar>,
    );
    expect(got).toBe(v.html.replace(' data-static', ''));
  }
});

test('a message with no answer says so with hasAction="false" and has no button', () => {
  const html = renderToStaticMarkup(<Snackbar hasAction="false">저장했습니다</Snackbar>);
  expect(html).toContain('data-has-action="false"');
  expect(html).not.toContain('<button');
});
