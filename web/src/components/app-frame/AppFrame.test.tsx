import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { AppFrame } from './AppFrame';
import navigationCss from '../../lib/ui/topics/navigation.css?raw';

// Every value file, whatever files the project keeps its values in.
const values = Object.values(
  import.meta.glob<string>('../../tokens/**/*.css', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
).join('\n');

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws the frame as a still specimen at 0.4 of its size to fit a catalogue cell; the
  // component is the live frame that fills the window. data-ui: the registry's hook for the part that moves the focus
  // from the skip link; the component does it in its own click handler (ADR-005, "Behaviour").
  expect(
    matchRegistry('app-frame', (p) => <AppFrame {...p}>화면</AppFrame>, {
      ignoreData: ['static', 'ui'],
    }),
  ).toEqual([]);
});

test('the skip link is off by default, and on it is the first thing in the frame and points at the screen', () => {
  expect(renderToStaticMarkup(<AppFrame side="곳">화면</AppFrame>)).not.toMatch(
    /skip|tabindex|<main[^>]* id=/,
  );
  const html = renderToStaticMarkup(
    <AppFrame skipLink="true" rail="true" railContent="줄" side="곳" topBar="막대">
      화면
    </AppFrame>,
  );
  const m =
    /^<div class="ui-app-frame"[^>]* data-skip-link="true"[^>]*><a class="ui-app-frame__skip" href="#([^"]+)">본문으로 건너뛰기<\/a><div class="ui-app-frame__rail">/.exec(
      html,
    );
  expect(m).not.toBeNull();
  expect(html).toContain(
    `<main class="ui-app-frame__screen" id="${m![1]}" tabindex="-1">화면</main>`,
  );
  // the registry's piece, with its own id
  const want = registryVariants('app-frame').find((v) => v.changed['skip-link'] === 'true')!.html;
  const id = /<a class="ui-app-frame__skip" href="#([^"]+)">본문으로 건너뛰기<\/a>/.exec(want)?.[1];
  expect(id).toBeDefined();
  expect(want).toContain(`<main class="ui-app-frame__screen" id="${id}" tabindex="-1">`);
  expect(renderToStaticMarkup(<AppFrame skipLink="true" skipLabel="화면으로 가기" />)).toContain(
    '>화면으로 가기</a>',
  );
});

test('the side, the top bar and the screen are drawn when given; the aside and the rail only when asked', () => {
  const html = renderToStaticMarkup(
    <AppFrame side="곳" topBar="막대" asideContent="자세히" railContent="줄" tabBar="탭">
      화면
    </AppFrame>,
  );
  expect(html).toBe(
    '<div class="ui-app-frame" data-form="pc" data-aside="none" data-rail="false"><nav class="ui-app-frame__side" aria-label="곳">곳</nav><header class="ui-app-frame__top">막대</header><main class="ui-app-frame__screen">화면</main></div>',
  );
  expect(renderToStaticMarkup(<AppFrame aside="right" asideContent="자세히" />)).toContain(
    '<aside class="ui-app-frame__aside" aria-label="자세히">자세히</aside>',
  );
  expect(renderToStaticMarkup(<AppFrame rail="true" railContent="줄" side="곳" />)).toMatch(
    /^<div[^>]*><div class="ui-app-frame__rail">줄<\/div><nav/,
  );
});

test('a caller may name the side column and the aside', () => {
  const named = renderToStaticMarkup(
    <AppFrame side="곳" aside="right" sideLabel="프로젝트" asideLabel="값 자세히" />,
  );
  expect(named).toContain('<nav class="ui-app-frame__side" aria-label="프로젝트">');
  expect(named).toContain('<aside class="ui-app-frame__aside" aria-label="값 자세히">');
});

test('a side column or a top bar not given is not drawn, so the screen takes its room', () => {
  expect(renderToStaticMarkup(<AppFrame>화면</AppFrame>)).toBe(
    '<div class="ui-app-frame" data-form="pc" data-aside="none" data-rail="false"><main class="ui-app-frame__screen">화면</main></div>',
  );
  expect(renderToStaticMarkup(<AppFrame side="곳">화면</AppFrame>)).not.toContain(
    'ui-app-frame__top',
  );
  expect(renderToStaticMarkup(<AppFrame topBar="막대">화면</AppFrame>)).not.toContain(
    'ui-app-frame__side',
  );
  expect(
    renderToStaticMarkup(
      <AppFrame side={false} topBar="">
        화면
      </AppFrame>,
    ),
  ).not.toMatch(/__side|__top/);
});

test('the tab bar is drawn last in the phone and auto forms, never in the PC form', () => {
  for (const form of ['phone', 'auto'] as const)
    expect(renderToStaticMarkup(<AppFrame form={form} tabBar="탭" />)).toMatch(
      /<div class="ui-app-frame__tab-bar">탭<\/div><\/div>$/,
    );
  expect(renderToStaticMarkup(<AppFrame form="pc" tabBar="탭" />)).not.toContain('tab-bar');
});

// A media query cannot read a role, so navigation.css writes --screen-pc-from in rem; this holds the two together.
test('the auto form switches at --screen-pc-from', () => {
  const role = /--screen-pc-from:\s*var\((--raw-[\w-]+)\)/.exec(values)?.[1];
  const px = new RegExp(`${role}:\\s*(\\d+)px`).exec(values)?.[1];
  expect(px).toBeDefined();
  const queries = [...navigationCss.matchAll(/@media \(width (?:<|>=) ([\d.]+)rem\)/g)].map((m) =>
    Number(m[1]),
  );
  expect(queries).toHaveLength(2);
  for (const rem of queries) expect(rem * 16).toBe(Number(px));
});
