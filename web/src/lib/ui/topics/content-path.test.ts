import { expect, test } from 'vitest';
import { splitPath } from './content-path';

test('a file keeps its extension apart, a folder its closing slash', () => {
  expect(splitPath('자료/2026-12/남쪽 입면.jpg')).toEqual({
    dir: '자료/2026-12/',
    head: '남쪽 입면',
    tail: '.jpg',
    last: '남쪽 입면.jpg',
  });
  expect(splitPath('자료/2026-12/')).toEqual({
    dir: '자료/',
    head: '2026-12',
    tail: '/',
    last: '2026-12/',
  });
});

test('backslashes divide too, and a name without an extension has no tail', () => {
  expect(splitPath('D:\\자료\\현장 사진\\README')).toEqual({
    dir: 'D:\\자료\\현장 사진\\',
    head: 'README',
    tail: '',
    last: 'README',
  });
  expect(splitPath('.gitignore').tail).toBe('');
});
