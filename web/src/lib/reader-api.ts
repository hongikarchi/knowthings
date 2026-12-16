import type { ReaderApi } from './reader-types';
import { serverReader } from './server-reader';

export const readerApi: ReaderApi = import.meta.env.DEV
  ? (await import('./sample/reader')).sampleReader
  : serverReader;
