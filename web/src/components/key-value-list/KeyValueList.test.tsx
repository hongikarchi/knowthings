import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { KeyValueList, type KeyValueRow } from './KeyValueList';
import basicsCss from '../../lib/ui/topics/basics.css?raw';

/** The registry's fields, the last one left empty. */
const items: KeyValueRow[] = [
  { label: '도면 번호', value: 'A-101', mono: true },
  { label: '축척', value: '1:200' },
  { label: '고친 날', value: '2026.12.14' },
  { label: '검토 의견', value: '' },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('key-value-list', (p) => <KeyValueList items={items} {...p} />)).toEqual([]);
});

test('the rows are the registry rows; an empty value is a dash', () => {
  for (const v of registryVariants('key-value-list'))
    expect(
      renderToStaticMarkup(<KeyValueList items={items} {...v.changed} />).replace(
        /data-empty=""/g,
        'data-empty',
      ),
    ).toBe(v.html);
});

test('with two columns the later half of the rows is marked as the second column’s', () => {
  const second = (n: number) =>
    renderToStaticMarkup(<KeyValueList columns="2" items={items.slice(0, n)} />)
      .split('<div class="ui-key-value-list__row"')
      .slice(1)
      .map((row) => row.startsWith(' data-column="2"'));
  expect(second(4)).toEqual([false, false, true, true]);
  // an odd one stays in the first column
  expect(second(3)).toEqual([false, false, true]);
  expect(renderToStaticMarkup(<KeyValueList items={items} />)).not.toContain('data-column=');
});

// A container query cannot read a private value, so the width the list folds at is written twice in its block.
test('the width the two columns fold at is the list’s own, written as --_two and in its container query', () => {
  const two =
    /\.ui-key-value-list\[data-columns='2'\] \{[^}]*--_two:\s*([\d.]+rem);[^}]*container-type: inline-size/.exec(
      basicsCss,
    )?.[1];
  expect(two).toBeDefined();
  expect(basicsCss).toContain(
    `@container (min-width: ${two}) {\n  .ui-key-value-list[data-columns='2']`,
  );
});
