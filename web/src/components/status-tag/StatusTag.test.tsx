import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { StatusTag } from './StatusTag';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('status-tag', (p) => <StatusTag {...p} />)).toEqual([]);
});

test('each status is the registry tag: its sign, then its word', () => {
  for (const v of registryVariants('status-tag'))
    expect(renderToStaticMarkup(<StatusTag {...v.changed} />)).toBe(v.html);
});

test('a label of its own replaces the word, the sign stays', () => {
  const got = renderToStaticMarkup(<StatusTag status="doing">작업 중</StatusTag>);
  expect(got).toMatch(/<svg class="ui-icon"[^]*<\/svg>작업 중<\/span>$/);
});

test('an empty label falls back to the status word, as the registry does', () => {
  expect(renderToStaticMarkup(<StatusTag status="review">{''}</StatusTag>)).toContain('검토 중');
});
