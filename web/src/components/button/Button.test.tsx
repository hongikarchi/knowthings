import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { uiIcon } from '../../lib/ui/react';
import { Button } from './Button';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('button', (p) => <Button {...p}>저장</Button>)).toEqual([]);
});

test('an icon-only button keeps the icon and drops the label', () => {
  const html = renderToStaticMarkup(
    <Button icon="only" iconContent={uiIcon('plus')} aria-label="더하기">
      더하기
    </Button>,
  );
  expect(html).toContain('class="ui-icon"');
  expect(html).not.toContain('>더하기<');
});

test('an icon may stand after the label', () => {
  expect(
    renderToStaticMarkup(
      <Button icon="end" iconContent={uiIcon('chevron-right')}>
        다음
      </Button>,
    ),
  ).toMatch(/>다음<svg/);
});
