import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry, registryVariants } from '../../lib/catalog/markup';
import { BackNavigation } from './BackNavigation';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('back-navigation', (p) => <BackNavigation {...p}>도면</BackNavigation>),
  ).toEqual([]);
});

test('each type is the registry button, icon and name', () => {
  for (const v of registryVariants('back-navigation').filter((x) => 'type' in x.changed)) {
    // The registry's arrow-label sample also names the button in full (도면으로 돌아가기). The component leaves that
    // to the caller on purpose: the visible name already names the button, so it adds no aria-label of its own.
    const label = v.changed.type === 'arrow-label' ? { 'aria-label': '도면으로 돌아가기' } : {};
    expect(
      renderToStaticMarkup(
        <BackNavigation type={v.changed.type as 'arrow'} {...label}>
          도면
        </BackNavigation>,
      ),
    ).toBe(v.html);
  }
});

test('without a visible name it is called 뒤로; the element is always a plain button', () => {
  const html = renderToStaticMarkup(<BackNavigation className="top" onClick={() => {}} />);
  expect(html).toMatch(
    /^<button type="button" class="ui-back-navigation top"[^>]*aria-label="뒤로"/,
  );
  expect(
    renderToStaticMarkup(<BackNavigation type="arrow-label">도면</BackNavigation>),
  ).not.toContain('aria-label');
});
