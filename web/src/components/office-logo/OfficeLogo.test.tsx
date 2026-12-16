import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { OfficeLogo } from './OfficeLogo';

test('the mark is read once by its name, whichever picture the theme shows', () => {
  const html = renderToStaticMarkup(<OfficeLogo />);
  expect(html.match(/삶것/g)).toHaveLength(1);
  expect(html.match(/alt=""/g)).toHaveLength(2);
});
