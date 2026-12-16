import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Checkbox } from './Checkbox';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // `checked` is the input's own boolean and `indeterminate` its own flag, so the catalogue's three values are mapped
  // here rather than with `booleans`. data-ui is the hook of UI.init; the component's behaviour is React's, so it
  // leaves it out.
  expect(
    matchRegistry(
      'checkbox',
      (p) => (
        <Checkbox
          {...p}
          checked={p.checked === 'true'}
          indeterminate={p.checked === 'indeterminate'}
          onChange={() => {}}
        >
          평면도
        </Checkbox>
      ),
      { ignoreData: ['ui'] },
    ),
  ).toEqual([]);
});

test('className and aria-* go to the input', () => {
  const html = renderToStaticMarkup(
    <Checkbox className="pick" aria-describedby="note" defaultChecked>
      평면도
    </Checkbox>,
  );
  expect(html).toMatch(/<label class="ui-checkbox" data-checked="true"/);
  expect(html).toMatch(/<input type="checkbox"[^>]*class="pick"/);
  expect(html).toContain('aria-describedby="note"');
});
