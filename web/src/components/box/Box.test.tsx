import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { Box } from './Box';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(matchRegistry('box', (p) => <Box heading="설정" {...p} />)).toEqual([]);
});

test('the heading names the section; head and foot are drawn only when given', () => {
  const full = renderToStaticMarkup(
    <Box heading="설정" headingLevel={3} action={<button>더하기</button>} foot="모두 셋">
      줄
    </Box>,
  );
  const id = /aria-labelledby="([^"]+)"/.exec(full)![1];
  expect(full).toContain(`<h3 class="ui-box__title" id="${id}">설정</h3>`);
  expect(full).toContain('<div class="ui-box__action"><button>더하기</button></div>');
  expect(full).toContain('<div class="ui-box__foot">모두 셋</div>');
  expect(renderToStaticMarkup(<Box>줄</Box>)).toBe(
    '<section class="ui-box" data-content="rows" data-ground="surface"><div class="ui-box__content">줄</div></section>',
  );
});
