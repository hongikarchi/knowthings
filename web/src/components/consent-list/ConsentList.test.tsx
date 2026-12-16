import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { allowed, ConsentList } from './ConsentList';

const items = [
  { value: 'files', title: '사진과 파일', desc: '도면과 사진을 올릴 때 씁니다' },
  { value: 'alerts', title: '알림', desc: '검토가 끝나면 알려 드립니다' },
  { value: 'place', title: '위치', desc: '현장 사진에 찍은 곳을 적습니다' },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="check-all" is the registry's hook for UI.init; in React the "allow all" row is the component's own state.
  expect(
    matchRegistry('consent-list', (p) => <ConsentList {...p} head="권한 허용" items={items} />, {
      ignoreData: ['ui'],
    }),
  ).toEqual([]);
});

test('the markup inside is the registry render for every variant, the hooks and the values aside', () => {
  for (const v of registryVariants('consent-list')) {
    const want = normalizeMarkup(v.html.replace(/ data-ui="[^"]*"/, ''));
    // the registry's required variant makes the first row required
    const rows = items.map((i, k) => ({
      ...i,
      required: k === 0 && v.changed.required === 'true',
    }));
    const got = normalizeMarkup(
      renderToStaticMarkup(<ConsentList {...v.changed} head="권한 허용" items={rows} />).replace(
        / value="[^"]*"/g,
        '',
      ),
    );
    expect(got).toBe(want);
  }
});

test('nothing is ticked unless asked; allowing every row ticks the first row', () => {
  expect(renderToStaticMarkup(<ConsentList items={items} aria-label="권한 허용" />)).not.toContain(
    'checked',
  );
  const html = renderToStaticMarkup(
    <ConsentList items={items} value={['files', 'alerts', 'place']} onChange={() => {}} />,
  );
  expect(html.match(/checked=""/g)).toHaveLength(4);
  // the partly-chosen look (indeterminate) is a property set on the live element, so a string render cannot show it
});

test('a required row is ticked, cannot be unticked, and is read as unavailable', () => {
  const rows = [{ ...items[0]!, required: true }, ...items.slice(1)];
  const html = renderToStaticMarkup(<ConsentList items={rows} head="권한 허용" />);
  expect(html).toContain('data-required="true"');
  const input = html.match(/<input [^>]*value="files"[^>]*>/)![0];
  expect(input).toContain('checked=""');
  expect(input).toContain('aria-disabled="true"');
  expect(html).toContain('<span class="ui-required-mark" data-type="word">필수</span>');
  // its value is always among the values allowed: allowing the rest ticks the allow-all row
  const all = renderToStaticMarkup(
    <ConsentList items={rows} value={['alerts', 'place']} onChange={() => {}} />,
  );
  expect(all.match(/checked=""/g)).toHaveLength(4);
});

test('a name goes to the row inputs only, so a form sends the values allowed', () => {
  const html = renderToStaticMarkup(<ConsentList items={items} name="allow" head="권한 허용" />);
  expect(html.match(/name="allow"/g)).toHaveLength(3);
  expect(html).toMatch(/^<fieldset class="ui-consent-list" data-all="true" data-required="false">/);
});

test('what is sent keeps a required row in, whatever is cleared, in the order of items', () => {
  const rows = [{ ...items[0]!, required: true }, ...items.slice(1)];
  expect(allowed(rows, [])).toEqual(['files']);
  expect(allowed(rows, ['place', 'alerts'])).toEqual(['files', 'alerts', 'place']);
  expect(allowed(items, [])).toEqual([]);
});
