import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';
import { ErrorState } from './ErrorState';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('error-state', (p) => (
      <ErrorState
        {...p}
        cause={
          <>
            서버 응답 없음 <code>503</code>
          </>
        }
        action={
          <Button variant="secondary" size="s" icon="start" iconContent={uiIcon('refresh')}>
            다시 시도
          </Button>
        }
      >
        도면을 열지 못했습니다
      </ErrorState>
    )),
  ).toEqual([]);
});

test('the cause is a note under the line, and retrying marks the root busy', () => {
  const html = renderToStaticMarkup(
    <ErrorState state="retrying" cause="서버 응답 없음">
      도면을 열지 못했습니다
    </ErrorState>,
  );
  expect(html).toContain('<p class="ui-empty-state__note">서버 응답 없음</p>');
  expect(html).toContain('aria-busy="true"');
});
