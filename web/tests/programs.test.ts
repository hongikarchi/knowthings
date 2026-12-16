import { expect, test } from 'vitest';

const sources = import.meta.glob<string>('../src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

test("neither program imports the other's screens or data, so that each is built alone", () => {
  const imports = (path: string) =>
    [...sources[path]!.matchAll(/from '([^']+)'/g)].map((m) => m[1]!);
  const of = (folder: string) => Object.keys(sources).filter((p) => p.includes(folder));
  expect(of('/pages/reader/').length && of('/pages/keeper/').length).toBeTruthy();
  for (const p of of('/pages/reader/')) expect(imports(p).join(' '), p).not.toMatch(/keeper/);
  for (const p of of('/pages/keeper/'))
    expect(imports(p).join(' '), p).not.toMatch(/pages\/reader|\.\.\/reader|reader-api/);
});
