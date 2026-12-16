import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badInput, noServer } from './contracts.ts';
import { originalPath, publicationUNC } from './open.ts';

const publication = '\\\\example-host\\updates\\data';

test('resolve a mapped drive but never interpret a local drive as a server', async () => {
  const mapped = await publicationUNC('Z:\\data', async (letter) => {
    assert.equal(letter, 'Z');
    return '\\\\example-host\\updates\\';
  });
  assert.equal(mapped, publication);
  await assert.rejects(
    publicationUNC('Y://other/share', async () => ''),
    noServer,
  );
});

test('originals use the selected server and the share from the archive', () => {
  assert.equal(
    originalPath(publication, '자료/첫 폴더\\둘/표 [1].pdf', '표 [1].pdf', 'file'),
    '\\\\example-host\\자료\\첫 폴더\\둘\\표 [1].pdf',
  );
  assert.equal(
    originalPath('//192.0.2.7/updates/data/', 'photos\\a.png', 'a.png', 'folder'),
    '\\\\192.0.2.7\\photos',
  );
});

test('a missing share, local path or device namespace cannot supply a server', () => {
  for (const source of ['', '//server', 'C:\\local', '//?/UNC/server/share', '//./share']) {
    assert.throws(() => originalPath(source, 'docs/a.pdf', 'a.pdf', 'file'), noServer);
  }
});

test('archive components cannot choose another host, drive, parent or stream', () => {
  for (const folder of [
    '',
    '/docs',
    '\\\\other\\docs',
    'docs//other/share',
    'docs/\\other',
    'C:\\docs',
    '../docs',
    'docs\\.. \\other',
    'docs/./sub',
  ]) {
    assert.throws(() => originalPath(publication, folder + '/a.pdf', 'a.pdf', 'folder'), badInput);
  }
  assert.throws(() => originalPath(publication, 'a.pdf', 'a.pdf', 'file'), badInput);
  assert.throws(() => originalPath(publication, 'docs/a.pdf', 'b.pdf', 'folder'), badInput);
  for (const name of ['', '..', 'x/a', '\\a', 'a.pdf:s', 'b.EXE', 'c.cmd .', 'd.LnK']) {
    assert.throws(() => originalPath(publication, 'docs/' + name, name, 'file'), badInput);
  }
});
