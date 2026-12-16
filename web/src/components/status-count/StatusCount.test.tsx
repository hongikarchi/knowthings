import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { StatusCount } from './StatusCount';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('status-count', (p) => <StatusCount count={3} {...p} />)).toEqual([]);
});

test('each variant is the registry button: sign, word, count, pressed and disabled', () => {
  for (const v of registryVariants('status-count'))
    expect(
      renderToStaticMarkup(<StatusCount count={3} {...v.changed} />).replace(
        'disabled=""',
        'disabled',
      ),
    ).toBe(v.html);
});

test('a numeric count is shown as digits and read with its words, which the caller may change', () => {
  const html = renderToStaticMarkup(
    <StatusCount status="review" count={4} countLabel={(n) => `${n}건`} />,
  );
  expect(html).toContain(
    '<span class="ui-status-count__count"><span class="ui-vh"> 4건</span><span aria-hidden="true">4</span></span>',
  );
  const count = (words: string, digits: number) =>
    `<span class="ui-status-count__count"><span class="ui-vh"> ${words}</span><span aria-hidden="true">${digits}</span></span>`;
  // nought is a count too, and so is a string of digits
  expect(renderToStaticMarkup(<StatusCount count={0} />)).toContain(count('0개', 0));
  expect(renderToStaticMarkup(<StatusCount count="12" />)).toContain(count('12개', 12));
  // anything else is shown and read as given
  expect(renderToStaticMarkup(<StatusCount count="많음" />)).toContain(
    '<span class="ui-status-count__count">많음</span>',
  );
});
