import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Home } from '../src/pages/Home';

test('the home page has one main heading', () => {
  expect(renderToStaticMarkup(<Home />).match(/<h1/g)).toHaveLength(1);
});
