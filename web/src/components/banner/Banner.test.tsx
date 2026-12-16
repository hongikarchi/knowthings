import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Banner } from './Banner';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui: the registry's cross is wired by UI.init; here it is React state.
  expect(
    matchRegistry(
      'banner',
      (p) => (
        <Banner action="새로 고침" detail="곧 자동으로 바뀝니다." {...p}>
          새 판이 있습니다
        </Banner>
      ),
      { ignoreData: ['ui'] },
    ),
  ).toEqual([]);
});

test('the action replaces the second line when there is one', () => {
  const withAction = renderToStaticMarkup(
    <Banner action="새로 고침" detail="곧 자동으로 바뀝니다.">
      새 판이 있습니다
    </Banner>,
  );
  expect(withAction).toContain('class="ui-banner__action"');
  expect(withAction).not.toContain('곧 자동으로');
  const without = renderToStaticMarkup(
    <Banner type="danger" hasAction="false" detail="연결을 확인해 주세요.">
      저장하지 못했습니다
    </Banner>,
  );
  expect(without).toContain('<span>연결을 확인해 주세요.</span>');
  expect(without).toContain('class="ui-banner__close"');
});

test('a warning and a failure are told apart by their signs, not by colour alone', () => {
  const sign = (type: 'warn' | 'danger') =>
    /<svg.*?<\/svg>/.exec(renderToStaticMarkup(<Banner type={type}>알림</Banner>))![0];
  expect(sign('warn')).not.toBe(sign('danger'));
});

test('a notice that must be answered has no cross', () => {
  const html = renderToStaticMarkup(
    <Banner closable="false" action="답하기">
      확인이 필요합니다
    </Banner>,
  );
  expect(html).toContain('data-closable="false"');
  expect(html).not.toContain('닫기');
});
