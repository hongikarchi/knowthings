/* index.ts: every drawing topic, registered with UI.topic in the order the catalogue lists them, after the UI topics.
   A topic is one <id>.ts (marks drawn on the shared sample sheet of ../draw.ts) and one <id>.css. */
import { UI, type Topic } from '../../ui/ui';
import { orient } from './orient';
import { marks } from './marks';
import { labels } from './labels';
import { frames } from './frames';
import { cad } from './cad';
import { buildings } from './building';
import { cadRecords } from '../cad-records';

export const topics: Topic[] = [orient, marks, labels, frames, cad, buildings];

/* each part's CAD records (../cad-records.ts) hang on its item, for the catalogue's panel and catalog.json */
topics.forEach((t) =>
  t.items.forEach((it) => {
    if (cadRecords[it.id]) it.cad = cadRecords[it.id];
  }),
);
topics.forEach((t) => UI.topic(t));
