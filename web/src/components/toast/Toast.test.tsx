import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Toast } from './Toast';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-static: the registry draws the message in place; the live one is placed by feedback.css.
  expect(
    matchRegistry('toast', (p) => <Toast {...p}>저장했습니다</Toast>, { ignoreData: ['static'] }),
  ).toEqual([]);
});

test('a state carries its sign; neutral has none', () => {
  expect(renderToStaticMarkup(<Toast>저장했습니다</Toast>)).not.toContain('ui-icon');
  expect(renderToStaticMarkup(<Toast type="success">저장했습니다</Toast>)).toContain(
    'class="ui-icon"',
  );
});
