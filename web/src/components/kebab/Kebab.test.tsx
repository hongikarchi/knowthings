import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { Kebab } from './Kebab';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('kebab', (p) => <Kebab {...p} />)).toEqual([]);
});

test('the default kebab is the registry markup, label and dots included', () => {
  expect(renderToStaticMarkup(<Kebab />)).toBe(registryVariants('kebab')[0]!.html);
});
