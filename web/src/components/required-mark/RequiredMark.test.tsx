import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, rootOf } from '../../lib/catalog/markup';
import { RequiredMark } from './RequiredMark';

/** The registry's mark inside its demo label (span.ui-label 이름), from its own root on. */
const own = (html: string) =>
  html.slice(html.search(/<(abbr|span) class="ui-required-mark"/), -'</span>'.length);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws the mark inside a label (span.ui-label, with the word 이름), so its root is that label;
  // every variant is compared from the mark's own root in the next test.
  const all = registryVariants('required-mark').map(
    (v) =>
      Object.entries(v.changed)
        .map(([k, x]) => `${k}=${x}`)
        .join(',') || 'defaults',
  );
  expect(matchRegistry('required-mark', (p) => <RequiredMark {...p} />, { skip: all })).toEqual([]);
});

test('every variant is the registry mark inside its label, root and inner markup', () => {
  for (const v of registryVariants('required-mark')) {
    const want = own(v.html);
    const got = renderToStaticMarkup(<RequiredMark {...v.changed} />);
    expect(rootOf(got)).toEqual(rootOf(want));
    expect(got).toBe(want);
  }
});
