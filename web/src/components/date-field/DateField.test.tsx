import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, normalizeMarkup } from '../../lib/catalog/markup';
import { DateField } from './DateField';

const sample = (p: Record<string, any>) => (
  <DateField
    label="제출일"
    helperText="↑ ↓ 키로 하나씩 바꿉니다"
    defaultValue={p.state === 'error' ? '2026-02-30' : '2026-12-14'}
    {...p}
  />
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="date-field" is the hook of UI.init; stepping and checking the date are React state here.
  expect(matchRegistry('date-field', sample, { ignoreData: ['ui'] })).toEqual([]);
});

test('the markup is the registry field, but its hook and the label id', () => {
  // The label's id is made per field (useId here, UI.uid in the registry): compared as one name.
  const ids = (h: string) => h.replace(/(aria-labelledby|id)="[^"]*"/g, '$1="label"');
  for (const v of registryVariants('date-field')) {
    const want = v.html.replace(' data-ui="date-field"', '');
    expect(ids(normalizeMarkup(renderToStaticMarkup(sample(v.changed))))).toBe(
      ids(normalizeMarkup(want)),
    );
  }
});

test('a date that does not exist marks the field invalid and says why; a whole date shows its weekday', () => {
  const wrong = renderToStaticMarkup(<DateField defaultValue="2026-13-01" helperText="도움" />);
  expect(wrong).toContain('aria-invalid="true"');
  expect(wrong).toContain('월은 1부터 12까지입니다');
  expect(renderToStaticMarkup(<DateField defaultValue="2026-12-15" />)).toContain('(화)');
  expect(renderToStaticMarkup(<DateField defaultValue="2026-12-" />)).not.toContain('aria-invalid');
  // a year being retyped is not an error yet
  expect(renderToStaticMarkup(<DateField defaultValue="20-02-30" />)).not.toContain('aria-invalid');
});
