import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Button } from '../button/Button';
import { LockedState } from './LockedState';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('locked-state', (p) => (
      <LockedState
        {...p}
        requirement="제출을 마치면 열립니다"
        action={<Button size="s">제출 마치기</Button>}
      >
        심사평이 잠겨 있습니다
      </LockedState>
    )),
  ).toEqual([]);
});

test('unlocked draws the open lock, which is not empty', () => {
  const html = renderToStaticMarkup(<LockedState state="unlocked">열렸습니다</LockedState>);
  expect(html).toContain('M7 11V7a5 5 0 0 1 9.9-1');
});
