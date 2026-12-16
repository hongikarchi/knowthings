import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { referenceOf } from '../../lib/sample/archive';
import { MaterialPanel } from './MaterialPanel';

const html = (target: { doc_id: number; mark: null } | null) =>
  renderToStaticMarkup(
    <MaterialPanel
      material={{ question: '얼마였나요?', kind: '출처', documents: [referenceOf(101)] }}
      target={target}
      onOpen={() => {}}
      onBack={() => {}}
      onClose={() => {}}
      load={() => new Promise(() => {})}
      open={async () => ({})}
    />,
  );

test('the column says which question its documents belong to', () => {
  expect(html(null)).toContain('질문: 얼마였나요?');
  expect(html(null)).toContain('가나다 주택 설계 계약서.pdf');
});

test('an open document takes the place of the list and names the way back to it', () => {
  expect(html({ doc_id: 101, mark: null })).toMatch(/ui-back-navigation[\s\S]*출처 1개/);
  expect(html({ doc_id: 101, mark: null })).toContain('질문: 얼마였나요?');
});
