import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { Gauge } from './Gauge';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws `over` with the value 64 and `within` with 54, against a limit of 60.
  expect(
    matchRegistry('gauge', (p) => (
      <Gauge {...p} value={p.state === 'over' ? 64 : 54} limit={60} label="건폐율" />
    )),
  ).toEqual([]);
});

test('every variant is the registry markup; past the limit it says so', () => {
  // The registry's markup has line breaks between its parts and closes its svg shapes with `/>`; React writes no
  // breaks and closes them with an end tag.
  for (const v of registryVariants('gauge'))
    expect(
      normalizeMarkup(
        renderToStaticMarkup(
          <Gauge
            {...v.changed}
            value={v.changed.state === 'over' ? 64 : 54}
            limit={60}
            label="건폐율"
          />,
        ).replace(/<\/(path|line)>/g, ''),
      ),
    ).toBe(normalizeMarkup(v.html.replace(/>\s+</g, '><')));
  const over = renderToStaticMarkup(<Gauge value={64} limit={60} />);
  expect(over).toContain('data-over=""');
  expect(over).toContain('한도 60% 초과');
  expect(renderToStaticMarkup(<Gauge state="over" value={54} limit={60} />)).not.toContain(
    'data-over',
  );
});
