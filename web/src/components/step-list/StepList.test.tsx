import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { StepList } from './StepList';

test('the steps before the running one are done and those after it wait', () => {
  const steps = ['a', 'b', 'c'].map((id) => ({ id, label: id }));
  const html = renderToStaticMarkup(<StepList label="순서" steps={steps} current="b" />);
  expect([...html.matchAll(/data-step="(\w+)"/g)].map((m) => m[1])).toEqual([
    'done',
    'running',
    'pending',
  ]);
});
