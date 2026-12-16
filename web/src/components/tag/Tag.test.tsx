import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Tag } from './Tag';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('tag', (p) => <Tag {...p}>완료</Tag>)).toEqual([]);
});

test('another sign takes the place of the tone’s own; none leaves it out', () => {
  const eye = renderToStaticMarkup(
    <Tag tone="accent" sign="eye">
      검토
    </Tag>,
  );
  expect(eye.match(/ui-icon/g)).toHaveLength(1);
  expect(eye).not.toBe(renderToStaticMarkup(<Tag tone="accent">검토</Tag>));
  expect(
    renderToStaticMarkup(
      <Tag tone="danger" sign="none">
        12.08
      </Tag>,
    ),
  ).not.toContain('ui-icon');
});

test('a state tone carries its sign before the label; neutral has none', () => {
  expect(renderToStaticMarkup(<Tag tone="warn">보류</Tag>)).toMatch(
    /<svg class="ui-icon"[^]*<\/svg>보류/,
  );
  expect(renderToStaticMarkup(<Tag>진행 중</Tag>)).not.toContain('ui-icon');
});
