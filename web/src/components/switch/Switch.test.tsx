import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, normalizeMarkup } from '../../lib/catalog/markup';
import { Switch } from './Switch';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // `checked` is the input's own boolean, so 'true' and 'false' are passed as booleans.
  expect(
    matchRegistry(
      'switch',
      (p) => (
        <Switch {...p} onChange={() => {}}>
          알림
        </Switch>
      ),
      {
        booleans: ['checked'],
      },
    ),
  ).toEqual([]);
});

test('every variant is the registry switch: the input, the track and the label', () => {
  for (const v of registryVariants('switch')) {
    const { checked, ...p } = v.changed;
    expect(
      normalizeMarkup(
        renderToStaticMarkup(
          <Switch {...p} checked={checked === 'true'} onChange={() => {}}>
            알림
          </Switch>,
        ),
      ),
    ).toBe(normalizeMarkup(v.html));
  }
});

test('className and aria-* go to the input; disabled disables it', () => {
  const html = renderToStaticMarkup(
    <Switch className="pick" aria-describedby="note" state="disabled" defaultChecked>
      자동 저장
    </Switch>,
  );
  expect(html).toMatch(/<label class="ui-switch" data-checked="true" data-state="disabled"/);
  expect(html).toMatch(/<input type="checkbox" role="switch"[^>]*disabled=""[^>]*class="pick"/);
  expect(html).toContain('aria-describedby="note"');
});
