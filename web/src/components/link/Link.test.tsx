import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Link } from './Link';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('link', (p) => (
      <Link href="#" {...p}>
        제출 안내
      </Link>
    )),
  ).toEqual([]);
});

test('an inline link has no arrow; an external one draws it after the label', () => {
  expect(renderToStaticMarkup(<Link href="#">안내</Link>)).not.toContain('ui-icon');
  expect(
    renderToStaticMarkup(
      <Link href="#" type="external">
        원문
      </Link>,
    ),
  ).toMatch(/원문<svg class="ui-icon" data-size="s"/);
});
