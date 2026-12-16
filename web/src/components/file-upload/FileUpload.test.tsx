import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, normalizeMarkup } from '../../lib/catalog/markup';
import { FileUpload } from './FileUpload';

const plan = [{ name: '평면도.pdf', size: '2.4MB' }];
const sample = (p: Record<string, any>) => (
  <FileUpload hint="PDF, JPG / 20MB까지" files={p.state === 'filled' ? plan : undefined} {...p} />
);
const bool = (p: Record<string, string>) =>
  'disabled' in p ? { ...p, disabled: p.disabled === 'true' } : p;

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="file-upload" is the hook of UI.init; choosing, dropping and removing are React state here.
  expect(
    matchRegistry('file-upload', sample, { ignoreData: ['ui'], booleans: ['disabled'] }),
  ).toEqual([]);
});

test('the markup is the registry upload, empty and filled, but its hook', () => {
  for (const v of registryVariants('file-upload')) {
    const want = v.html.replace(' data-ui="file-upload"', '');
    expect(normalizeMarkup(renderToStaticMarkup(sample(bool(v.changed))))).toBe(
      normalizeMarkup(want),
    );
  }
});

test('more than one file says how many more, with each size written as the registry does', () => {
  const html = renderToStaticMarkup(
    <FileUpload
      files={[
        { name: '배치도.pdf', size: 3 * 1048576 },
        { name: '단면도.pdf', size: 1000 },
      ]}
    />,
  );
  expect(html).toContain('<span>배치도.pdf 외 1개</span><i>3.0MB</i>');
  expect(html).toContain('aria-label="배치도.pdf 빼기"');
});

test('turned off, the input and the cross are off, with or without a file', () => {
  const empty = renderToStaticMarkup(<FileUpload disabled />);
  expect(empty).toContain('data-disabled="true"');
  expect(empty).toMatch(/<input[^>]* disabled=""/);
  const held = renderToStaticMarkup(<FileUpload disabled files={plan} />);
  expect(held).toContain('data-state="filled" data-disabled="true"');
  expect(held).toMatch(/<button[^>]* disabled=""/);
});
