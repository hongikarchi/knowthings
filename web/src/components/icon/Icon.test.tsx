import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryIcons, registryVariants } from '../../lib/catalog/markup';
import { Icon } from './Icon';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('icon', (p) => <Icon name="file" {...p} />)).toEqual([]);
});

test('the whole svg is the registry render', () => {
  for (const v of registryVariants('icon'))
    expect(renderToStaticMarkup(<Icon name="file" {...v.changed} />).replace(/\/>/g, '>')).toBe(
      v.html.replace(/\/>/g, '>'),
    );
});

test('every icon the registry lists draws, under its name', () => {
  for (const [name, body] of Object.entries(registryIcons()))
    expect(renderToStaticMarkup(<Icon name={name} />)).toContain(body);
});

test('a named icon is an image; otherwise it is hidden', () => {
  expect(renderToStaticMarkup(<Icon name="search" aria-label="찾기" />)).toContain('role="img"');
  expect(renderToStaticMarkup(<Icon name="search" />)).toContain('aria-hidden="true"');
  expect(renderToStaticMarkup(<Icon name="search" aria-labelledby="t" />)).toContain('role="img"');
});
