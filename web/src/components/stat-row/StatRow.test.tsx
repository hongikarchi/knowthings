import { expect, test } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { StatTile, type StatTileProps } from '../stat-tile/StatTile';
import { StatRow, type StatRowProps } from './StatRow';
import basicsCss from '../../lib/ui/topics/basics.css?raw';

type Tile = StatTileProps & { figure: ReactNode };
/** The registry's samples: the four figures of a screen, and the three of an opened thing. */
const tiles: Tile[] = [
  { label: '진행 중인 일', figure: '15', unit: '건', deltaContent: '+3', since: '지난주보다' },
  { label: '이번 주 마감', figure: '5', unit: '건', delta: 'none', time: '12.18까지' },
  {
    label: '마감 지난 일',
    figure: '2',
    unit: '건',
    tone: 'danger',
    deltaContent: '+1',
    since: '어제보다',
  },
  { label: '닫힌 일', figure: '38', unit: '%', delta: 'none', time: '24건 가운데 9건' },
];
const strip: Tile[] = [
  { label: '고칠 도면', figure: '6', unit: '장' },
  { label: '반영한 요청', figure: '3', unit: '/ 4 건' },
  { label: '남은 날', figure: '3', unit: '일' },
];
const sample = (p: StatRowProps) => {
  const band = p.type === 'strip';
  const list = band ? strip : tiles.slice(0, p.columns === '3' ? 3 : 4);
  return (
    <StatRow {...p}>
      {list.map(({ figure, ...t }, i) => (
        <StatTile key={i} size="s" {...(band ? { delta: 'none', frame: 'none' } : {})} {...t}>
          {figure}
        </StatTile>
      ))}
    </StatRow>
  );
};

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('stat-row', sample)).toEqual([]);
});

test('with the sample tiles, every variant is the registry markup', () => {
  for (const v of registryVariants('stat-row'))
    expect(renderToStaticMarkup(sample(v.changed as StatRowProps))).toBe(v.html);
});

test('the strip takes the frame off a tile that kept it', () => {
  const rule = /\.ui-stat-row\[data-type='strip'\] > \* \{([^}]*)\}/.exec(basicsCss)?.[1] ?? '';
  expect(rule).toMatch(/border:\s*0/);
  expect(rule).toMatch(/border-radius:\s*0/);
});
