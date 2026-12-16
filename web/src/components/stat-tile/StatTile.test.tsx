import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { StatTile, type StatTileProps } from './StatTile';

/** The registry's sample, with the amount it writes for each change. */
const amounts: Record<string, string> = { up: '+12', down: '−12', flat: '0' };
const sample = (p: StatTileProps) => (
  <StatTile
    label="진행 중인 일"
    unit="건"
    deltaContent={amounts[p.delta ?? 'up']}
    since="지난주보다"
    time="12.14 기준"
    {...p}
  >
    128
  </StatTile>
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('stat-tile', sample)).toEqual([]);
});

test('with the sample filled in, every variant is the registry markup', () => {
  for (const v of registryVariants('stat-tile'))
    expect(renderToStaticMarkup(sample(v.changed as StatTileProps))).toBe(v.html);
});

test('without an amount no change is shown', () => {
  expect(renderToStaticMarkup(<StatTile label="도면">12</StatTile>)).not.toContain(
    'ui-stat-tile__delta',
  );
});
