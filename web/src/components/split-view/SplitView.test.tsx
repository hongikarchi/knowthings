import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { SplitPane, SplitView } from './SplitView';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // the registry draws a small specimen of it (data-static), and gives its part the divider (data-ui)
  expect(
    matchRegistry('split-view', (p) => <SplitView {...p} />, { ignoreData: ['static', 'ui'] }),
  ).toEqual([]);
});

const panes = {
  start: (
    <SplitPane side="start" aria-label="목록" head={<b>목록</b>} foot="발">
      줄
    </SplitPane>
  ),
  end: (
    <SplitPane side="end" aria-label="내용">
      글
    </SplitPane>
  ),
};

test('a bar is drawn only with something in it; a pane keeps its head and foot around what scrolls', () => {
  expect(renderToStaticMarkup(<SplitView {...panes} />)).not.toContain('ui-split-view__bar');
  const html = renderToStaticMarkup(
    <SplitView heading="도면" headingLevel={1} actions="단추" {...panes} />,
  );
  expect(html).toContain(
    '<header class="ui-split-view__bar"><h1 class="ui-split-view__heading">도면</h1><div class="ui-split-view__actions">단추</div></header>',
  );
  expect(html).toContain(
    '<section class="ui-split-view__pane" data-side="start" aria-label="목록"><header class="ui-split-view__head"><b>목록</b></header><div class="ui-split-view__body">줄</div><footer class="ui-split-view__foot">발</footer></section>',
  );
});

test('the divider says its width and limits, and is not there for two equal panes', () => {
  const html = renderToStaticMarkup(
    <SplitView resizable="true" narrow="end" width={640} least={480} most={800} {...panes} />,
  );
  expect(html).toContain(
    'role="separator" tabindex="0" aria-orientation="vertical" aria-label="두 칸의 너비" aria-valuemin="480" aria-valuemax="800" aria-valuenow="640"',
  );
  expect(html).toContain('--_width:640px;--_least:480px;--_other:384px');
  expect(
    renderToStaticMarkup(<SplitView resizable="true" narrow="none" {...panes} />),
  ).not.toContain('separator');
});
