import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { AnswerView, Sentences } from './AnswerView';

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

test('only what comes while the answer is written flows in, and its text is whole in the page', () => {
  const sentence = {
    text: '첫 번째 문장입니다.',
    checked: true,
    citations: [{ source: 1, quote: null, passage: { start_byte: 0, byte_length: 6 } }],
  };
  const pieces = (first: boolean) =>
    renderToStaticMarkup(
      <Sentences sentences={[sentence]} from={first ? 0 : 1} onCite={() => {}} />,
    );
  expect(pieces(true).match(/kt-answer__piece/g)).toHaveLength(4);
  expect(pieces(false)).not.toContain('kt-answer__piece');
  const plain = (html: string) => html.replace(/<[^>]*>/g, '');
  expect(plain(pieces(true))).toBe(plain(pieces(false)));
});

test('a quote from a table shows the lines of its cell, not their mark', () => {
  const html = renderToStaticMarkup(
    <AnswerView
      sentences={[
        {
          text: '1층은 주차장입니다.',
          checked: true,
          citations: [
            {
              source: 1,
              quote: { text: '1층<br>주차장', start_byte: 2 },
              passage: { start_byte: 0, byte_length: 40 },
            },
          ],
        },
      ]}
      onCite={() => {}}
    />,
  );
  expect(html).toContain('“1층\n주차장”');
});
