// The one place the keeper's screens get their data from, as reader-api.ts is for the reader's.
import type { KeeperApi } from './keeper-types';
import { serverKeeper } from './server-keeper';

export const keeperApi: KeeperApi = import.meta.env.DEV
  ? (await import('./sample/keeper')).sampleKeeper
  : serverKeeper;
