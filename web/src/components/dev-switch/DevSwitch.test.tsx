import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { scenario, scenarios } from '../../lib/sample/scenario';
import DevSwitch from './DevSwitch';

test('the switch offers every state of the sample and names the one shown', () => {
  scenario.set('late');
  const html = renderToStaticMarkup(<DevSwitch />);
  for (const label of Object.values(scenarios)) expect(html).toContain(label);
  expect(html).toContain(`견본: ${scenarios.late}`);
  scenario.set('answered');
});
