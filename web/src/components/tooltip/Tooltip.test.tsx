import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';
import { Tooltip, TooltipAnchor } from './Tooltip';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws the tooltip in place; the live one hangs from its anchor.
  expect(
    matchRegistry('tooltip', (p) => <Tooltip {...p}>내려받기</Tooltip>, {
      ignoreData: ['static'],
    }),
  ).toEqual([]);
});

test('the anchor holds the control and its tooltip', () => {
  const html = renderToStaticMarkup(
    <TooltipAnchor>
      <Button
        icon="only"
        iconContent={uiIcon('download')}
        aria-label="내려받기"
        aria-describedby="tip"
      />
      <Tooltip id="tip" show>
        내려받기
      </Tooltip>
    </TooltipAnchor>,
  );
  expect(html).toMatch(/^<span class="ui-tooltip-anchor"><button/);
  expect(html).toContain('data-show="true"');
});
