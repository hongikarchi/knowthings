import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { Avatar, AvatarGroup } from './Avatar';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('avatar', (p) => <Avatar {...p}>김</Avatar>)).toEqual([]);
});

test('every variant is the registry markup, the letter or the person icon inside', () => {
  for (const v of registryVariants('avatar'))
    expect(renderToStaticMarkup(<Avatar {...v.changed}>김</Avatar>)).toBe(v.html);
});

test('a group draws the first faces, says how many more, and is named by everyone', () => {
  const html = renderToStaticMarkup(
    <AvatarGroup names={['김설계', '이구조', '박시공']} max={2}>
      <Avatar size="s">김</Avatar>
      <Avatar size="s">이</Avatar>
      <Avatar size="s">박</Avatar>
    </AvatarGroup>,
  );
  expect(html).toContain('role="img" aria-label="김설계, 이구조, 박시공"');
  expect(html.match(/ui-avatar"/g)).toHaveLength(2);
  expect(html).toContain('>+1<');
});
