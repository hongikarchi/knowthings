import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Popover, PopoverAnchor } from './Popover';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws the open panel in place; the live one floats from its anchor.
  expect(
    matchRegistry(
      'popover',
      (p) => (
        <Popover open aria-label="공유" {...p}>
          <p className="ui-popover__title">링크로 공유</p>
        </Popover>
      ),
      { ignoreData: ['static'] },
    ),
  ).toEqual([]);
});

test('closed it draws nothing; open it hangs in its anchor after the opener', () => {
  expect(renderToStaticMarkup(<Popover>판</Popover>)).toBe('');
  const html = renderToStaticMarkup(
    <PopoverAnchor>
      <button type="button" aria-haspopup="dialog" aria-expanded="true">
        공유
      </button>
      <Popover open aria-label="공유">
        판
      </Popover>
    </PopoverAnchor>,
  );
  expect(html).toMatch(
    /^<span class="ui-popover-anchor"><button[^>]*>공유<\/button><div class="ui-popover ui-float"/,
  );
});
