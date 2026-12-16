import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { matchRegistry } from '../../lib/catalog/markup';
import { CommentThread } from './CommentThread';

test('the root matches the registry', () => {
  expect(matchRegistry('comment-thread', (p) => <CommentThread {...p}>글</CommentThread>)).toEqual(
    [],
  );
});

test('replies and the box for the next one stand in a named group, which is not there without them', () => {
  expect(renderToStaticMarkup(<CommentThread>글</CommentThread>)).toBe(
    '<div class="ui-comment-thread">글</div>',
  );
  expect(
    renderToStaticMarkup(
      <CommentThread replies="답" write="칸">
        글
      </CommentThread>,
    ),
  ).toBe(
    '<div class="ui-comment-thread">글<div class="ui-comment-thread__replies" role="group" aria-label="답글">답<div class="ui-comment-thread__write">칸</div></div></div>',
  );
});
