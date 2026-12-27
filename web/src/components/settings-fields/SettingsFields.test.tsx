import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { complete, SettingsFields } from './SettingsFields';

const value = { person: '홍길동', database_folder: 'Z:\\sample' };

test('the folder is not asked when the installer brought it', () => {
  const html = (hideFolder: boolean) =>
    renderToStaticMarkup(
      <SettingsFields value={value} hideFolder={hideFolder} onChange={() => {}} />,
    );
  expect(html(false)).toContain('알것 자료 폴더');
  expect(html(true)).not.toContain('알것 자료 폴더');
  expect(html(true)).toContain('이름');
});

test('a name and every address must be filled in', () => {
  expect(complete(value)).toBe(true);
  expect(complete({ ...value, person: ' ' })).toBe(false);
  expect(complete({ ...value, database_folder: 'Z:\\sample; ' })).toBe(false);
});
