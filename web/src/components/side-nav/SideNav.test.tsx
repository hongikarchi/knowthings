import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';
import { Person } from '../person/Person';
import { SideNav, SideNavGroup, SideNavItem, sideNavRow, type SideNavProps } from './SideNav';

const code = (c: string) => <span className="ui-mono">{c}</span>;
/** The registry's sample: four places, three projects, the person at the foot. */
const sample = (p: SideNavProps) => (
  <SideNav
    mark={uiIcon('layers')}
    name="작업판"
    note="설계 사무소"
    foot={
      <Person layout="stack" roleContent="건축가">
        김설계
      </Person>
    }
    {...p}
  >
    <SideNavGroup aria-label="주 메뉴">
      <SideNavItem href="#" icon={uiIcon('folder')} current>
        도면
      </SideNavItem>
      <SideNavItem href="#" icon={uiIcon('check-circle')} count={7} state={p.state}>
        내 작업
      </SideNavItem>
      <SideNavItem href="#" icon={uiIcon('calendar')}>
        일정
      </SideNavItem>
      <SideNavItem href="#" icon={uiIcon('settings')}>
        설정
      </SideNavItem>
    </SideNavGroup>
    <SideNavGroup
      label="프로젝트"
      action={
        <Button
          variant="ghost"
          size="s"
          icon="only"
          iconContent={uiIcon('plus')}
          aria-label="새 프로젝트"
        />
      }
    >
      <SideNavItem
        meta={<>{code('P-01')} · 실시설계</>}
        count={15}
        countLabel={(n) => `열린 일 ${n}건`}
        current
      >
        증축 설계
      </SideNavItem>
      <SideNavItem
        meta={<>{code('P-02')} · 계획설계</>}
        count={6}
        countLabel={(n) => `열린 일 ${n}건`}
      >
        주택 신축
      </SideNavItem>
      <SideNavItem
        meta={<>{code('P-03')} · 준공</>}
        count={
          <>
            {uiIcon('check', 's')}
            <span className="ui-vh">닫힘</span>
          </>
        }
      >
        전시장 개보수
      </SideNavItem>
    </SideNavGroup>
  </SideNav>
);

/** Both sides without what differs by design: the registry's hooks for UI.init's pick (in React the current row is
    the caller's state), and the generated ids. */
const plain = (html: string) =>
  normalizeMarkup(
    html
      .replace(/ data-pick/g, '')
      .replace(/ data-ui="pick"/g, '')
      .replace(/ data-current="true"/g, '')
      .replace(/ (id|aria-labelledby)="[^"]*"/g, ' $1="x"'),
  );

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('side-nav', sample)).toEqual([]);
});

test('with the sample filled in, every variant is the registry markup', () => {
  for (const v of registryVariants('side-nav'))
    expect(plain(renderToStaticMarkup(sample(v.changed as SideNavProps)))).toBe(plain(v.html));
});

test('a place is a link and current as a page; a thing of a labelled group is a button, current as true', () => {
  const html = renderToStaticMarkup(sample({}));
  expect(html).toContain('<a href="#" class="ui-side-nav__item" aria-current="page">');
  expect(html).toContain('<button type="button" class="ui-side-nav__item" aria-current="true">');
});

test('a row that cannot be used says so, stays focusable and ignores a press', () => {
  let pressed = 0;
  const el = sideNavRow({ disabled: true, onClick: () => pressed++, children: '설정' }, 'page');
  const html = renderToStaticMarkup(el);
  expect(html).toContain('aria-disabled="true"');
  expect(html).not.toContain(' disabled');
  const row = (el.props as { children: { props: { onClick: (e: unknown) => void } } }).children;
  let stopped = 0;
  row.props.onClick({ preventDefault: () => stopped++, stopPropagation: () => stopped++ });
  expect([pressed, stopped]).toEqual([0, 2]);
});

test('a head or a foot not given is not drawn', () => {
  const html = renderToStaticMarkup(
    <SideNav>
      <SideNavGroup aria-label="주 메뉴">
        <SideNavItem href="#">도면</SideNavItem>
      </SideNavGroup>
    </SideNav>,
  );
  expect(html).not.toMatch(/__head|__foot|__label/);
  expect(html).toContain('<div class="ui-side-nav__body">');
});
