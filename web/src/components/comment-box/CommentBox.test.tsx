import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { CommentBox } from './CommentBox';

test('the root matches the registry for the defaults and every single-prop variant', () => {
  expect(
    matchRegistry('comment-box', (p) => <CommentBox {...p} />, { ignoreData: ['ui'] }),
  ).toEqual([]);
});

test('a text not sent yet keeps the box open; an empty one cannot be sent', () => {
  const full = renderToStaticMarkup(<CommentBox defaultValue="문을 옮겨 주세요" />);
  expect(full).toContain('data-state="open"');
  expect(full).not.toContain('disabled');
  const empty = renderToStaticMarkup(<CommentBox />);
  expect(empty).toContain('data-state="rest"');
  expect(empty).toContain('disabled');
});

test('a reply can be given up; the field says an @ brings a list only when there are names', () => {
  expect(renderToStaticMarkup(<CommentBox onCancel={() => {}} />)).toContain('취소');
  expect(renderToStaticMarkup(<CommentBox />)).not.toContain('취소');
  expect(renderToStaticMarkup(<CommentBox names={[{ name: '김설계' }]} />)).toContain(
    'aria-autocomplete="list"',
  );
  expect(renderToStaticMarkup(<CommentBox />)).not.toContain('aria-autocomplete');
});
