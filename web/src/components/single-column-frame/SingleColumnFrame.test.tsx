import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { SingleColumnFrame } from './SingleColumnFrame';
import loginCss from '../../lib/ui/topics/login.css?raw';

// Every value file, whatever files the project keeps its values in.
const values = Object.values(
  import.meta.glob<string>('../../tokens/**/*.css', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
).join('\n');

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws the frame as a still specimen at a fifth of its size to fit a catalogue cell; the
  // component is the live frame that fills the window.
  expect(
    matchRegistry('single-column-frame', (p) => <SingleColumnFrame {...p}>단</SingleColumnFrame>, {
      ignoreData: ['static'],
    }),
  ).toEqual([]);
});

test('the heading comes first and the foot last, each only when given', () => {
  expect(
    renderToStaticMarkup(
      <SingleColumnFrame heading="로그인" foot="처음이면 가입하기">
        칸
      </SingleColumnFrame>,
    ),
  ).toBe(
    '<div class="ui-single-column-frame" data-form="pc"><main class="ui-single-column-frame__column"><h1 class="ui-single-column-frame__heading">로그인</h1>칸<p class="ui-single-column-frame__foot">처음이면 가입하기</p></main></div>',
  );
  expect(
    renderToStaticMarkup(
      <SingleColumnFrame form="phone" heading="" foot={false}>
        칸
      </SingleColumnFrame>,
    ),
  ).toBe(
    '<div class="ui-single-column-frame" data-form="phone"><main class="ui-single-column-frame__column">칸</main></div>',
  );
});

// A media query cannot read a role, so login.css writes --screen-pc-from in rem; this holds the two together.
test('the auto form switches at --screen-pc-from', () => {
  const role = /--screen-pc-from:\s*var\((--raw-[\w-]+)\)/.exec(values)?.[1];
  const px = new RegExp(`${role}:\\s*(\\d+)px`).exec(values)?.[1];
  expect(px).toBeDefined();
  const queries = [...loginCss.matchAll(/@media \(width (?:<|>=) ([\d.]+)rem\)/g)].map((m) =>
    Number(m[1]),
  );
  expect(queries).toHaveLength(1);
  for (const rem of queries) expect(rem * 16).toBe(Number(px));
});
