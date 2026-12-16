import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants, normalizeMarkup } from '../../lib/catalog/markup';
import { PasswordField } from './PasswordField';

const sample = (p: Record<string, any>) => (
  <PasswordField
    id="pw"
    defaultValue={p.state === 'error' ? 'plan' : 'plan-2026'}
    helperText={p.state === 'error' ? '8자 이상 적어 주세요' : '8자 이상, 숫자를 섞어서'}
    {...p}
  />
);

test('the root matches the registry for the defaults and every single-prop variant', () => {
  // data-ui="password-field" is the hook of UI.init; showing and the Caps Lock warning are React state here.
  expect(matchRegistry('password-field', sample, { ignoreData: ['ui'] })).toEqual([]);
});

test('the markup is the registry field, but its hook and the generated id', () => {
  for (const v of registryVariants('password-field')) {
    const want = v.html.replace(' data-ui="password-field"', '').replace(/pw-\d+/g, 'pw');
    expect(normalizeMarkup(renderToStaticMarkup(sample(v.changed)))).toBe(normalizeMarkup(want));
  }
});

test('the eye shows what is typed; className and aria-* go to the input', () => {
  const html = renderToStaticMarkup(
    <PasswordField defaultVisible="true" className="wide" aria-describedby="note" />,
  );
  expect(html).toMatch(/data-visible="true"/);
  expect(html).toMatch(/<input class="ui-input ui-password-field__input wide"[^>]*type="text"/);
  expect(html).toContain('aria-describedby="note"');
  expect(html).toContain('aria-pressed="true"');
});
