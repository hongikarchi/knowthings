import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { ColorPicker } from './ColorPicker';

const colors = [
  { name: '--color-ink', value: '#1A1A1A' },
  { name: '--color-accent', value: '#2F5D8A' },
];

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui is the hook of UI.init; opening, the plane and the picks are React state here.
  expect(
    matchRegistry(
      'color-picker',
      (p) => (
        <ColorPicker
          {...p}
          label="선 색"
          defaultValue="#2F5D8A"
          colors={colors}
          helperText="hex 값이나 var(--이름)"
        />
      ),
      { ignoreData: ['ui'] },
    ),
  ).toEqual([]);
});

test('a reference to a project colour shows that colour on the swatch and is marked in the list', () => {
  const html = renderToStaticMarkup(
    <ColorPicker label="선 색" value="var(--color-accent)" colors={colors} expanded="true" />,
  );
  expect(html).toContain('style="--_v:#2F5D8A"');
  expect(html).toMatch(/aria-selected="true" data-value="var\(--color-accent\)"/);
  expect(html).not.toMatch(/role="dialog"[^>]*hidden=""/);
});

test('a hex literal places the plane at its hue and the thumb at its saturation and brightness', () => {
  const html = renderToStaticMarkup(<ColorPicker value="#FF0000" />);
  expect(html).toContain('hsl(0 100% 50%)');
  expect(html).toContain('left:100%;top:0%');
});
