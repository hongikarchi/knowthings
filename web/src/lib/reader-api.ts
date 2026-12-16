// The one place the reader's screens get their data from. The sample stands in for the server: the real one
// replaces this file's export and nothing else.
import type { ReaderApi } from './reader-types';
import { sampleReader } from './sample/reader';

export const readerApi: ReaderApi = sampleReader;
