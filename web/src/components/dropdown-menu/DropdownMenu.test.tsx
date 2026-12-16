import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, rootOf } from '../../lib/catalog/markup';
import { Kebab } from '../kebab/Kebab';
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem } from './DropdownMenu';

const sample = (p: Record<string, any>) => (
  <DropdownMenu trigger="자료" {...p}>
    {['도면 목록', '보고서', '현장 사진'].map((t) => (
      <DropdownMenuItem key={t} href="#">
        {t}
      </DropdownMenuItem>
    ))}
  </DropdownMenu>
);
/** The registry's dropdown menu inside its demo page, from its own root on. */
const own = (html: string) => html.slice(html.indexOf('<span class="ui-dropdown-menu"'));

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // The registry draws the menu inside a demo page (div.demo-web-nav-page, with a menu bar around it), so its root
  // is that page; every variant is compared from the menu's own root in the next test.
  const all = registryVariants('dropdown-menu').map(
    (v) =>
      Object.entries(v.changed)
        .map(([k, x]) => `${k}=${x}`)
        .join(',') || 'defaults',
  );
  expect(matchRegistry('dropdown-menu', sample, { skip: all })).toEqual([]);
});

test('every variant matches the registry menu inside its demo page, root and inner markup', () => {
  for (const v of registryVariants('dropdown-menu')) {
    const want = own(v.html);
    // React writes a boolean attribute as `hidden=""`; the registry as `hidden`.
    const got = renderToStaticMarkup(sample(v.changed)).replace(/ (hidden|data-static)=""/g, ' $1');
    expect(rootOf(got)).toEqual(rootOf(want));
    expect(want.slice(0, got.length)).toBe(got);
  }
});

test('a Kebab is the trigger of a row menu; its list is a popover lined up at the end; its items are buttons', () => {
  const html = renderToStaticMarkup(
    <DropdownMenu trigger={<Kebab size="s" />} align="end">
      <DropdownMenuItem tone="danger">연결 끊기</DropdownMenuItem>
    </DropdownMenu>,
  );
  expect(html).toMatch(
    /^<span class="ui-dropdown-menu" data-state="closed"><button type="button" class="ui-kebab"/,
  );
  expect(html).toContain('aria-haspopup="menu" aria-expanded="false"');
  // A row menu opens in the top layer, so a scrolling table frame does not cut it.
  expect(html).toContain('data-align="end" popover="manual"');
  expect(html).toContain(
    '<button type="button" class="ui-opt" role="menuitem" tabindex="-1" data-tone="danger">연결 끊기</button>',
  );
});

test('a menu may hold a row that is turned on and off, and a line before what removes', () => {
  const html = renderToStaticMarkup(
    <DropdownMenu trigger="더" defaultState="open">
      <DropdownMenuItem checked>알림</DropdownMenuItem>
      <DropdownMenuDivider />
      <DropdownMenuItem tone="danger">지우기</DropdownMenuItem>
    </DropdownMenu>,
  );
  expect(html).toContain('role="menuitemcheckbox" aria-checked="true"');
  expect(html).toContain('<span class="ui-sep" role="separator"></span>');
  expect(html).toMatch(/role="menuitem" tabindex="-1" data-tone="danger"/i);
});
