// The one place the keeper's screens get their data from, as reader-api.ts is for the reader's.
import type { KeeperApi } from './keeper-types';
import { sampleKeeper } from './sample/keeper';

export const keeperApi: KeeperApi = sampleKeeper;
