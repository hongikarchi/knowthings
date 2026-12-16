import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { CopyLink } from './CopyLink';

const url = 'https://example.com/s/a1b2';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui: the registry's copying is wired by UI.init; here it is React state (ADR-005, "Behaviour").
  expect(
    matchRegistry('copy-link', (p) => <CopyLink url={url} {...p} />, { ignoreData: ['ui'] }),
  ).toEqual([]);
});

test('every variant has the registry markup inside: field and button, icon and label', () => {
  // data-ui is UI.init's hook (left out here); React's attribute order and `/>` are evened out by normalizeMarkup.
  for (const v of registryVariants('copy-link'))
    expect(normalizeMarkup(renderToStaticMarkup(<CopyLink url={url} {...v.changed} />))).toBe(
      normalizeMarkup(v.html.replace(' data-ui="copy-link"', '')),
    );
});

test('className and handlers go to the root; the field shows the address without its scheme', () => {
  const html = renderToStaticMarkup(<CopyLink url="http://a.kr/x" className="wide" />);
  expect(html).toMatch(/^<div class="ui-copy-link wide"[^>]*data-link="http:\/\/a.kr\/x"/);
  expect(html).toContain('value="a.kr/x"');
});
