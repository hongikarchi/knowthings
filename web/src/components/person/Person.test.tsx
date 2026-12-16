import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { Avatar } from '../avatar/Avatar';
import { Person, PersonGroup, type PersonProps } from './Person';

const sample = (p: PersonProps) => (
  <Person roleContent="건축가" {...p}>
    김설계
  </Person>
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('person', sample)).toEqual([]);
});

test('every variant is the registry markup: the face, the name, the role where it shows', () => {
  for (const v of registryVariants('person'))
    expect(renderToStaticMarkup(sample(v.changed as PersonProps))).toBe(v.html);
});

test('the face is the first letter of a text name, hidden from screen readers, or the caller’s own avatar', () => {
  expect(renderToStaticMarkup(<Person>박도면</Person>)).toContain(
    '<span class="ui-avatar" data-size="s" aria-hidden="true">박</span>',
  );
  const own = renderToStaticMarkup(
    <Person avatar={<Avatar size="s" status="online" aria-hidden />}>박도면</Person>,
  );
  expect(own).toContain('data-status="online"');
  expect(own.match(/ui-avatar/g)).toHaveLength(1);
});

test('without its words no role is drawn; a group is a plain row of people', () => {
  expect(renderToStaticMarkup(<Person>박도면</Person>)).not.toContain('ui-person__role');
  expect(
    renderToStaticMarkup(
      <PersonGroup>
        <Person role="hidden">김설계</Person>
        <Person role="hidden">한구조</Person>
      </PersonGroup>,
    ),
  ).toMatch(/^<span class="ui-person-group"><span class="ui-person"/);
});
