/* index.ts: every page template, registered with Layout.template in the order the catalogue and the template viewer
   list them. A template is one <id>.ts (slots, sample, body) and one <id>.css (where its slots stand). */
import { Layout } from '../layout/layout';
import { cover } from './cover';
import { contents } from './contents';
import { opener } from './opener';
import { bleed } from './bleed';
import { statement } from './statement';
import { building } from './building';
import { pictureText } from './picture-text';
import { mapTiles } from './map-tiles';
import { planKey } from './plan-key';
import { pictureRow } from './picture-row';
import { comparison } from './comparison';
import { terms } from './terms';
import { schedule } from './schedule';
import { workTable } from './work-table';
import { roles } from './roles';
import { phases } from './phases';
import { timeAxis } from './time-axis';
import { bigNumber } from './big-number';
import { cardGrid } from './card-grid';
import { stageCard } from './stage-card';
import { flow } from './flow';
import { pictureWall } from './picture-wall';
import { profile } from './profile';
import { closing } from './closing';

export const templates = [
  cover,
  contents,
  opener,
  bleed,
  statement,
  building,
  pictureText,
  mapTiles,
  planKey,
  pictureRow,
  comparison,
  terms,
  schedule,
  workTable,
  roles,
  phases,
  timeAxis,
  bigNumber,
  cardGrid,
  stageCard,
  flow,
  pictureWall,
  profile,
  closing,
];

templates.forEach((t) => Layout.template(t));
