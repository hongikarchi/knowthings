import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, normalizeMarkup, registryVariants } from '../../lib/catalog/markup';
import { Button } from '../button/Button';
import { PermissionRequest } from './PermissionRequest';

/** The registry's sample: asking for the location, or after it was refused. */
const sample = (p: Record<string, any>) =>
  p.state === 'denied' ? (
    <PermissionRequest
      {...p}
      reason="설정에서 다시 켤 수 있습니다"
      action={
        <Button variant="secondary" size="s">
          설정 열기
        </Button>
      }
    >
      위치 권한이 꺼져 있습니다
    </PermissionRequest>
  ) : (
    <PermissionRequest
      {...p}
      action={
        <Button variant="primary" size="s">
          위치 허용
        </Button>
      }
    >
      주변 현장을 보려면 위치 권한이 필요합니다
    </PermissionRequest>
  );

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('permission-request', sample)).toEqual([]);
});

test('every variant is the registry markup: icon, line, reason and action', () => {
  for (const v of registryVariants('permission-request'))
    expect(normalizeMarkup(renderToStaticMarkup(sample(v.changed)))).toBe(normalizeMarkup(v.html));
});

test('another permission gives its own icon', () => {
  const html = renderToStaticMarkup(
    <PermissionRequest glyph="camera">
      현장 사진을 찍으려면 카메라 권한이 필요합니다
    </PermissionRequest>,
  );
  expect(html).toMatch(/<span class="ui-empty-state__icon"><svg class="ui-icon"[^>]*><[a-z]/);
  expect(html).not.toContain('<circle cx="12" cy="10" r="3"/>');
});
