// Dependency-free checks for the JSON Schema keywords used by the contract fixtures.
import { readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(`../contracts/${name}`, import.meta.url), 'utf8'));
export const files = {
  'admin.openapi.json': read('admin.openapi.json'),
  'core.schema.json': read('core.schema.json'),
  'current.schema.json': read('current.schema.json'),
  'parts.schema.json': read('parts.schema.json'),
  'question-log.schema.json': read('question-log.schema.json'),
  'reader.openapi.json': read('reader.openapi.json'),
};

function resolve(file, ref) {
  const [target, pointer = ''] = ref.split('#');
  const name = target || file;
  let node = files[name];
  for (const key of pointer.split('/').slice(1)) node = node[key];
  return [name, node];
}

const typeOk = (t, v) =>
  t === 'null' ? v === null
  : t === 'integer' ? Number.isInteger(v)
  : t === 'array' ? Array.isArray(v)
  : t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v)
  : typeof v === t;

// Returns the errors of value v against schema s (read from `file`), as strings.
export function check(file, s, v, at = '$') {
  if (s === false) return [`${at}: forbidden`];
  if (s.$ref) {
    const [f, target] = resolve(file, s.$ref);
    const errors = check(f, target, v, at);
    if (errors.length) return errors;
  }
  const errors = [];
  const fail = (why) => errors.push(`${at}: ${why}`);
  if (s.type && ![s.type].flat().some((t) => typeOk(t, v))) return [`${at}: not ${s.type}`];
  if ('const' in s && v !== s.const) fail(`not ${s.const}`);
  if (s.enum && !s.enum.includes(v)) fail(`not one of ${s.enum}`);
  if (typeof v === 'string') {
    if (s.minLength && v.length < s.minLength) fail('too short');
    if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) fail(`does not match ${s.pattern}`);
  }
  if (typeof v === 'number') {
    if ('minimum' in s && v < s.minimum) fail('too small');
    if ('maximum' in s && v > s.maximum) fail('too large');
  }
  if (Array.isArray(v)) {
    if ('maxItems' in s && v.length > s.maxItems) fail('too many items');
    if (s.items) v.forEach((x, i) => errors.push(...check(file, s.items, x, `${at}[${i}]`)));
  }
  if (typeOk('object', v)) {
    if (s.minProperties && Object.keys(v).length < s.minProperties) fail('too few properties');
    if (s.maxProperties && Object.keys(v).length > s.maxProperties) fail('too many properties');
    for (const k of s.required ?? []) if (!(k in v)) fail(`missing ${k}`);
    for (const [k, x] of Object.entries(v)) {
      if (s.propertyNames) errors.push(...check(file, s.propertyNames, k, at));
      if (Object.hasOwn(s.properties ?? {}, k)) errors.push(...check(file, s.properties[k], x, `${at}.${k}`));
      else if (s.additionalProperties !== undefined) errors.push(...check(file, s.additionalProperties, x, `${at}.${k}`));
    }
  }
  for (const sub of s.allOf ?? []) errors.push(...check(file, sub, v, at));
  if (s.oneOf) {
    const passing = s.oneOf.filter((sub) => check(file, sub, v, at).length === 0).length;
    if (passing !== 1) fail(`matches ${passing} of oneOf`);
  }
  return errors;
}
