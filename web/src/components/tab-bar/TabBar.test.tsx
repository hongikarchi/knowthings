import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { UI } from '../../lib/ui/ui';
import '../../lib/ui/icons';
import { TabBar, type TabBarItem } from './TabBar';

// the registry's own render, for combinations markup.json does not hold; its behaviours are not wired here
UI.part ??= () => {};
const { navigation } = await import('../../lib/ui/topics/navigation');
const tabBarItem = navigation.items.find((i) => i.id === 'tab-bar')!;
const registry = (p: Record<string, string>) =>
  tabBarItem.render!({ ...UI.defaults(tabBarItem), ...p });

const items: TabBarItem[] = [
  { id: 'home', label: '홈', icon: 'home' },
  { id: 'drawings', label: '도면', icon: 'folder', badge: 3 },
  { id: 'news', label: '알림', icon: 'bell', badge: true },
  { id: 'settings', label: '설정', icon: 'settings' },
];
const sample = (p: Record<string, any>) => <TabBar items={items} {...p} />;
/** The registry's bar from its own root on: the left rail is drawn inside a demo box (div.demo-navigation-railbox). */
const own = (html: string) => html.slice(html.indexOf('<nav class="ui-tab-bar"'));
/** data-ui and data-pick are the registry's hooks for UI.init's pick; here the current place is React state. */
const bare = (html: string) =>
  html.replace(/ data-ui="pick"| data-pick/g, '').replace(/<\/div>$/, '');

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // side=left: the registry's root is the demo box around the rail; it is compared from the bar's root below.
  expect(matchRegistry('tab-bar', sample, { ignoreData: ['ui'], skip: ['side=left'] })).toEqual([]);
});

test('every variant is the registry bar, root and inner markup', () => {
  for (const v of registryVariants('tab-bar'))
    expect(renderToStaticMarkup(sample(v.changed))).toBe(bare(own(v.html)));
});

test('with badge the dot is on the places marked, and a chosen place is current', () => {
  expect(renderToStaticMarkup(<TabBar items={items} />)).not.toContain('ui-tab-bar__badge');
  const html = renderToStaticMarkup(<TabBar items={items} badge="true" defaultSelected="news" />);
  expect(html).toContain('data-badge="true"');
  expect(html).toMatch(/aria-current="page">.*?<span class="ui-badge ui-tab-bar__badge"/);
});

test('a count is drawn on its place, and said in the name of a place without words', () => {
  const html = renderToStaticMarkup(<TabBar items={items} badge="true" labels="false" />);
  expect(html).toContain('aria-label="도면 3" title="도면"><svg class="ui-icon"');
  expect(html).toContain('<span class="ui-badge ui-tab-bar__badge" data-type="count">3</span>');
});

test('each place takes its own props: a link with href, its own onClick, data-* and className', () => {
  const html = renderToStaticMarkup(
    <TabBar
      items={[
        { id: 'home', label: '홈', icon: 'home', href: '/home', 'data-place': 'home' },
        { id: 'news', label: '알림', icon: 'bell', onClick: () => {}, className: 'wide' },
      ]}
    />,
  );
  expect(html).toMatch(
    /<a href="\/home" data-place="home" class="ui-tab-bar__item" aria-current="page">/,
  );
  expect(html).toMatch(/<button type="button" class="ui-tab-bar__item wide">/);
});

test("a place's own props never undo the bar's: its name, the current place, and target only on a link", () => {
  const html = renderToStaticMarkup(
    <TabBar
      labels="false"
      badge="true"
      items={[
        { id: 'a', label: '홈', icon: 'home', 'aria-label': undefined, title: undefined },
        { id: 'b', label: '도면', icon: 'folder', badge: 120, target: '_blank', rel: 'x' },
        { id: 'c', label: '알림', icon: 'bell', badge: 2, 'aria-label': '새 알림' },
      ]}
    />,
  );
  expect(html).toContain('aria-current="page" aria-label="홈" title="홈"');
  expect(html).toContain('aria-label="도면 99+"');
  expect(html).toContain('data-type="count">99+</span>');
  expect(html).not.toContain('target=');
  expect(html).toContain('aria-label="새 알림 2"');
});

test('the rail with names is the registry rail with names, root and inner markup', () => {
  for (const badge of ['false', 'true'])
    expect(renderToStaticMarkup(sample({ side: 'left', labels: 'true', badge }))).toBe(
      bare(own(registry({ side: 'left', labels: 'true', badge }))),
    );
});

test('the rail shows no words unless asked; asked, a short name under each icon, the whole name as its tip', () => {
  const plain = renderToStaticMarkup(<TabBar items={items} side="left" />);
  expect(plain).toContain('data-labels="auto"');
  expect(plain).toContain('aria-label="홈" title="홈"');
  expect(plain).not.toContain('<span>홈</span>');
  const named = renderToStaticMarkup(
    <TabBar items={items} side="left" labels="true" badge="true" />,
  );
  expect(named).toContain('data-labels="true"');
  expect(named).not.toContain('aria-label="홈"');
  expect(named).toMatch(
    /<button type="button" class="ui-tab-bar__item" aria-current="page" title="홈"><svg class="ui-icon"[^]*?<\/svg><span>홈<\/span><\/button>/,
  );
  expect(named).toMatch(
    /<span>도면<\/span><span class="ui-badge ui-tab-bar__badge" data-type="count">3<\/span>/,
  );
});
