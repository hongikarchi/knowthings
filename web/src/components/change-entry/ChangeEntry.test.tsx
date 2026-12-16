import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { ChangeEntry, type ChangeEntryProps, type ChangeField } from './ChangeEntry';

/** The registry's change: three fields, the last one empty before. */
const fields: ChangeField[] = [
  { label: '축척', before: '1:100', after: '1:200', mono: true },
  { label: '상태', before: '진행 중', after: '완료' },
  { label: '검토 의견', before: '', after: '배치 다시 볼 것' },
];
const sample = (p: Partial<ChangeEntryProps>) => (
  <ChangeEntry
    author="김설계"
    time="12.14 15:20"
    dateTime="2026-12-14T15:20"
    fields={fields}
    {...p}
  />
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('change-entry', sample)).toEqual([]);
});

test('with the sample filled in, every variant is the registry markup', () => {
  // React writes the boolean `open` as open="" and keeps dateTime's case; HTML reads both the same.
  for (const v of registryVariants('change-entry'))
    expect(
      renderToStaticMarkup(sample(v.changed as Partial<ChangeEntryProps>))
        .replace(/ open=""/, ' open')
        .replace(/dateTime=/, 'datetime='),
    ).toBe(v.html);
});

test('a folded entry is closed and says so', () => {
  const html = renderToStaticMarkup(sample({ defaultExpanded: 'false' }));
  expect(html).toContain('data-expanded="false"');
  expect(html).not.toContain(' open');
});
