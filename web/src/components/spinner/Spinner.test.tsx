import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { Spinner } from './Spinner';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('spinner', (p) => <Spinner {...p} />)).toEqual([]);
});

test('every variant is the registry markup: the words shown or as the label', () => {
  for (const v of registryVariants('spinner'))
    expect(renderToStaticMarkup(<Spinner {...v.changed} />)).toBe(v.html);
});

test('the caller names the wait', () => {
  expect(renderToStaticMarkup(<Spinner>도면을 여는 중</Spinner>)).toContain(
    'aria-label="도면을 여는 중"',
  );
  expect(renderToStaticMarkup(<Spinner label="true">도면을 여는 중</Spinner>)).toMatch(
    /role="status">도면을 여는 중<\/span>$/,
  );
});
