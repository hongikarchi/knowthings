import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/content.css';
import { cx } from '../../lib/ui/react';

/** 댓글 묶음 (Comment thread): a comment and the replies under it, a step in from its text. Give it CommentItems: the
    first is the comment, `replies` are those of size `s`, and `write` is a CommentBox for the next reply.
    Registry: `comment-thread` in src/lib/ui/topics/content.ts. */
export interface CommentThreadProps extends HTMLAttributes<HTMLDivElement> {
  /** The comment that is answered. */
  children?: ReactNode;
  /** The replies, oldest first. */
  replies?: ReactNode;
  /** What a screen reader calls the replies. */
  repliesLabel?: string;
  /** Where the next reply is written, shown while the caller wants it. */
  write?: ReactNode;
}

export function CommentThread({
  children,
  replies,
  repliesLabel = '답글',
  write,
  className,
  ...rest
}: CommentThreadProps) {
  return (
    <div className={cx('ui-comment-thread', className)} {...rest}>
      {children}
      {(replies != null || write != null) && (
        <div className="ui-comment-thread__replies" role="group" aria-label={repliesLabel}>
          {replies}
          {write != null && <div className="ui-comment-thread__write">{write}</div>}
        </div>
      )}
    </div>
  );
}
