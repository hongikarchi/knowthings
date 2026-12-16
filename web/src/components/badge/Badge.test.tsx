import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Badge } from './Badge';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('badge', (p) => <Badge {...p}>3</Badge>)).toEqual([]);
});

test('a dot drops the count', () => {
  expect(renderToStaticMarkup(<Badge>12</Badge>)).toContain('>12<');
  expect(renderToStaticMarkup(<Badge type="dot">12</Badge>)).not.toContain('12');
});
