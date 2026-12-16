// The sample answers in the contracts' own shapes, so that the real server can take its place unseen.
import { expect, test } from 'vitest';
import admin from '../../contracts/admin.openapi.json';
import reader from '../../contracts/reader.openapi.json';
import { sampleKeeper } from '../src/lib/sample/keeper';
import { sampleReader } from '../src/lib/sample/reader';

type Json = Record<string, any>;
const files: Record<string, Json> = { 'reader.openapi.json': reader, 'admin.openapi.json': admin };

const typeOk = (t: string, v: unknown) =>
  t === 'null'
    ? v === null
    : t === 'integer'
      ? Number.isInteger(v)
      : t === 'array'
        ? Array.isArray(v)
        : t === 'object'
          ? v !== null && typeof v === 'object' && !Array.isArray(v)
          : typeof v === t;

/** The ways `v` breaks the schema: the keywords the contracts use for an answer. */
function broken(file: string, s: Json, v: any, at = '$'): string[] {
  if (s.$ref) {
    const [target, pointer] = (s.$ref as string).split('#');
    const name = target || file;
    const node = pointer!
      .split('/')
      .slice(1)
      .reduce((n: Json, key) => n[key], files[name]!);
    return broken(name, node, v, at);
  }
  if (s.oneOf) {
    const tries = (s.oneOf as Json[]).map((o) => broken(file, o, v, at));
    return tries.some((t) => !t.length) ? [] : tries.flat();
  }
  if (s.type && ![s.type].flat().some((t: string) => typeOk(t, v))) return [`${at}: not ${s.type}`];
  const wrong: string[] = (s.allOf ?? []).flatMap((o: Json) => broken(file, o, v, at));
  if (s.enum && !s.enum.includes(v)) wrong.push(`${at}: not one of ${s.enum}`);
  if (s.pattern && typeof v === 'string' && !new RegExp(s.pattern).test(v))
    wrong.push(`${at}: ${v}`);
  if (Array.isArray(v) && s.items)
    v.forEach((x, i) => wrong.push(...broken(file, s.items, x, `${at}[${i}]`)));
  if (typeOk('object', v)) {
    for (const key of s.required ?? []) if (!(key in v)) wrong.push(`${at}: no ${key}`);
    for (const [key, x] of Object.entries(v))
      if (s.properties?.[key]) wrong.push(...broken(file, s.properties[key], x, `${at}.${key}`));
      else if (s.additionalProperties === false) wrong.push(`${at}: unexpected ${key}`);
  }
  return wrong;
}

const fits = (file: string, operation: string, answer: unknown) => {
  const { schema } =
    files[file]!.paths[`/api/${operation}`].post.responses[200].content['application/json'];
  expect(broken(file, schema, answer), operation).toEqual([]);
};

test('the reader sample answers as the contract says', async () => {
  const file = 'reader.openapi.json';
  const question = '가나다 주택의 설계비는 얼마였나요?';
  const answer = await sampleReader.create_answer({ question });
  const { question_id } = answer;
  fits(file, 'create_answer', answer);
  fits(file, 'update_answer', await sampleReader.update_answer({ question_id, rating: 'good' }));
  fits(file, 'search_documents', await sampleReader.search_documents({ question }));
  fits(file, 'get_document', await sampleReader.get_document({ doc_id: 101 }));
  fits(file, 'list_projects', await sampleReader.list_projects({ text: '주택' }));
  const all = await sampleReader.list_projects({});
  fits(file, 'list_projects', all);
  expect(all.projects.length).toBeGreaterThan(1);
  fits(file, 'get_project', await sampleReader.get_project({ project_id: 1 }));
  fits(file, 'list_questions', await sampleReader.list_questions({}));
  fits(file, 'get_database', await sampleReader.get_database());
}, 15000);

test('the keeper sample answers as the contract says', async () => {
  const file = 'admin.openapi.json';
  fits(file, 'get_archive', await sampleKeeper.get_archive());
  fits(file, 'update_database', await sampleKeeper.update_database({ dry_run: true }));
  const bad = await sampleKeeper.list_bad_answers();
  fits(file, 'list_bad_answers', bad);
  const { question_id } = bad.entries[0]!;
  const resolved = await sampleKeeper.update_bad_answer({ question_id, doc_id: null });
  fits(file, 'update_bad_answer', resolved);
  expect((await sampleKeeper.list_bad_answers()).entries).toHaveLength(bad.entries.length - 1);
});
