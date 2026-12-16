import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { ValueSwatch } from './ValueSwatch';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('value-swatch', (p) => <ValueSwatch value="var(--color-ink-2)" {...p} />),
  ).toEqual([]);
});

test('the value is the inline --_v; a type swatch writes its line of type', () => {
  expect(renderToStaticMarkup(<ValueSwatch kind="space" value="var(--space-5)" />)).toBe(
    '<span class="ui-value-swatch" data-kind="space" data-size="m" style="--_v:var(--space-5)" aria-hidden="true"><span class="ui-value-swatch__mark"></span></span>',
  );
  expect(
    renderToStaticMarkup(<ValueSwatch kind="type" value="13px" aria-label="본문 13px" />),
  ).toContain('role="img"');
  expect(renderToStaticMarkup(<ValueSwatch kind="type" value="13px" />)).toContain('>가Aa<');
});
