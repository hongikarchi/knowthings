import { readFileSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { getAsset, isSea } from 'node:sea';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const ajv = new Ajv2020({ strict: false, ownProperties: true });
addFormats.default(ajv);

function read(file: string) {
  return JSON.parse(
    isSea()
      ? getAsset(file, 'utf8')
      : readFileSync(new URL('../../../contracts/' + file, import.meta.url), 'utf8'),
  );
}
function load(file: string) {
  const schema = read(file);
  ajv.addSchema(schema, file);
  return schema;
}

export const reader = load('reader.openapi.json');
export const admin = isSea() ? undefined : load('admin.openapi.json');
load('diagnostics.schema.json');
load('question-log.schema.json');
export const partsPointer: string = load('parts.schema.json').title;
load('core.schema.json');
// Where npm puts Codex. The core starts the program that the sign-in check asks.
export const codexPath: string = read('codex.json').pathInAppData;

export const schema = <T = unknown>(ref: string) => ajv.compile<T>({ $ref: ref });
export const validReply = schema<{
  id: string;
  op?: string;
  error?: unknown;
  progress?: Record<string, unknown>;
  result?: unknown;
}>('core.schema.json#/$defs/Reply');
export const validLog = schema('question-log.schema.json');
export const validPointer = schema<{
  version: string;
  model: { name: string; size: number; sha256: string };
}>('parts.schema.json');
export const validError = schema('reader.openapi.json#/components/schemas/Error');

export const badInput = { code: 'bad_input', message: '입력한 내용을 확인해 주세요.' };
export const coreFailed = {
  code: 'core_failed',
  message: '자료 처리 프로그램에 연결할 수 없습니다.',
};
export const noServer = { code: 'no_server', message: '사무실 네트워크에 연결해 주세요.' };
export const noSpace = {
  code: 'no_space',
  message: 'PC에 남은 공간이 부족합니다. 공간을 비운 뒤 다시 받아 주세요.',
};
export const notFound = { code: 'not_found', message: '요청한 항목을 찾을 수 없습니다.' };

/**
 * Whether the office's folder is in reach. Until the first parts are published it has the pointer
 * that readers before them follow.
 */
export const published = (folder: string) =>
  Promise.any([partsPointer, 'current.json'].map((name) => access(join(folder, name)))).then(
    () => true,
    () => false,
  );
