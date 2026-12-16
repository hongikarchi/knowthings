import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { AnswerView } from './AnswerView';

test('only a sentence whose quote was not found is marked as not checked', () => {
  const html = (checked: boolean) =>
    renderToStaticMarkup(
      <AnswerView
        sentences={[
          {
            text: '문장',
            checked,
            citations: [{ source: 2, quote: null, passage: { start_byte: 0, byte_length: 6 } }],
          },
        ]}
        onCite={() => {}}
      />,
    );
  expect(html(false)).toContain('원문에서 확인하지 못함');
  expect(html(true)).not.toContain('원문에서 확인하지 못함');
  expect(html(true)).toContain('출처 2 열기');
});
