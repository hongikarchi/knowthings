import {
  Children,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/content.css';
import { hideLastStop } from '../../lib/ui/fold';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';
import { MarkdownView } from '../markdown-view/MarkdownView';

/** One photo put on a comment: a picture by its address, or a node of the caller's (a picture component). */
export interface CommentPhoto {
  src?: string;
  /** What the photo shows; the button that opens it is named "<alt> 크게 보기", or "사진 N 크게 보기" without it. */
  alt?: string;
  node?: ReactNode;
}

/** One file put on a comment. */
export interface CommentFile {
  name: ReactNode;
  /** Its size, set in tabular figures ("2.4MB"). */
  size?: ReactNode;
  /** Where it opens. Without it the file is shown, not a link. */
  href?: string;
}

/** 댓글 한 개 (Comment item): what one person wrote, with who and when, the text as a small read-only markdown view,
    then the photos (each opens large) or a file. Comments and their replies are stacked by CommentThread. Registry: `comment-item` in src/lib/ui/topics/content.ts. */
export interface CommentItemProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** What is put on the comment; the caller gives the photos or the file it names. */
  media?: 'none' | 'photos' | 'file';
  /** `selected` is the comment pointed at (a link to it was opened); which one is the caller's state. */
  state?: 'default' | 'selected';
  /** Who wrote it: a person, or the AI (`ai`): a bot for a face, on a quiet ground. Say so in words too, in
      `author` or `marks`: the face is hidden from screen readers. */
  by?: 'person' | 'ai';
  /** `s` is a reply's: a smaller face. */
  size?: 'm' | 's';
  /** A long text: `folded` shows its first `foldLines` lines and a button that opens it, `open` starts opened. The
      button is there only while the text is longer than that. */
  fold?: 'none' | 'folded' | 'open';
  foldLines?: number;
  /** The words of the fold's button. */
  moreLabel?: string;
  lessLabel?: string;
  /** The avatar's content; by default the first letter of the text in `author`. Hidden from screen readers, as
      the name follows it. */
  avatar?: ReactNode;
  /** Who wrote it. */
  author?: ReactNode;
  /** Beside the name: a small Tag or two (`size` is the tag's own). */
  marks?: ReactNode;
  /** At the end of the head: what can be done with this comment, a small Button or two and a Kebab of size `s`. Seen
      while the pointer or the focus is in the comment; always under a finger. */
  tools?: ReactNode;
  /** When, as people read it ("2시간 전"). */
  time?: ReactNode;
  /** When, as a machine reads it: the time element's dateTime ("2026-12-14T09:20"). */
  dateTime?: string;
  /** The text as a markdown renderer's HTML; or give it as `children`. Only HTML the host trusts or has sanitised:
      it is put in as it is. */
  html?: string;
  /** The text as a markdown renderer's React output. */
  children?: ReactNode;
  /** The photos, shown when `media` is `photos`. */
  photos?: CommentPhoto[];
  /** Called with the photo's place (from 0) when it is pressed, to open it large. */
  onPhotoOpen?: (index: number) => void;
  /** The file, shown when `media` is `file`. */
  file?: CommentFile;
}

/** The first letter of the first text in a node: of `<>이구조 <small>구조</small></>` it is 이. */
function firstLetter(node: ReactNode): string | null {
  if (typeof node === 'string' || typeof node === 'number')
    return [...String(node).trim()][0] ?? null;
  if (isValidElement<{ children?: ReactNode }>(node)) return firstLetter(node.props.children);
  if (Array.isArray(node))
    for (const x of Children.toArray(node)) {
      const c = firstLetter(x);
      if (c) return c;
    }
  return null;
}

export function CommentItem({
  media = 'none',
  state = 'default',
  by = 'person',
  size = 'm',
  fold = 'none',
  foldLines = 6,
  moreLabel = '펼치기',
  lessLabel = '접기',
  avatar,
  author,
  marks,
  tools,
  time,
  dateTime,
  html,
  children,
  photos = [],
  onPhotoOpen,
  file,
  className,
  ...rest
}: CommentItemProps) {
  const text = (
    <MarkdownView density="compact" tasks="read-only" html={html}>
      {children}
    </MarkdownView>
  );
  return (
    <article
      className={cx('ui-comment-item', className)}
      {...dataProps({ media, state, by, size, fold })}
      {...rest}
    >
      <span className="ui-avatar" data-size={size} aria-hidden="true">
        {avatar ?? (by === 'ai' ? uiIcon('bot') : firstLetter(author))}
      </span>
      <div className="ui-comment-item__main">
        <header className="ui-comment-item__head">
          <b className="ui-comment-item__author">{author}</b>
          {marks}
          <time className="ui-comment-item__time" dateTime={dateTime}>
            {time}
          </time>
          {tools != null && <span className="ui-comment-item__tools">{tools}</span>}
        </header>
        {fold === 'none' ? (
          text
        ) : (
          <Fold start={fold} lines={foldLines} more={moreLabel} less={lessLabel}>
            {text}
          </Fold>
        )}
        {media === 'photos' && photos.length > 0 && (
          <div className="ui-comment-item__photos">
            {photos.map((ph, i) => (
              <button
                key={i}
                type="button"
                className="ui-comment-item__photo"
                aria-label={`${ph.alt || `사진 ${i + 1}`} 크게 보기`}
                onClick={() => onPhotoOpen?.(i)}
              >
                {ph.node ?? <img src={ph.src} alt={ph.alt ?? ''} />}
              </button>
            ))}
          </div>
        )}
        {media === 'file' && file && <FileLink file={file} />}
      </div>
    </article>
  );
}

/** A text of which the first lines are shown until it is opened; with no more than those it is just the text. */
function Fold({
  start,
  lines,
  more,
  less,
  children,
}: {
  start: 'folded' | 'open';
  lines: number;
  more: string;
  less: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(start === 'open');
  const [long, setLong] = useState(true);
  useEffect(() => {
    const el = box.current;
    // opened there is nothing to measure against: it stays as long as it was found to be
    if (!el || open) return;
    let show = () => {};
    const look = () => {
      setLong(el.scrollHeight > el.clientHeight + 1);
      show();
      show = hideLastStop(el);
    };
    look();
    const seen = new ResizeObserver(look);
    seen.observe(el);
    return () => {
      seen.disconnect();
      show();
    };
  }, [open, children, lines]);
  return (
    <>
      <div
        ref={box}
        className="ui-comment-item__text"
        data-open={String(open)}
        style={{ '--_lines': lines } as CSSProperties}
        // the keys reached a link in what is folded away
        onFocus={(e) => {
          const seen = e.currentTarget.getBoundingClientRect();
          if (!open && e.target.getBoundingClientRect().top >= seen.bottom) setOpen(true);
        }}
      >
        {children}
      </div>
      {long && (
        <button
          type="button"
          className="ui-comment-item__more"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? less : more}
        </button>
      )}
    </>
  );
}

/** The file: a link when it has an address, otherwise the same row as text. */
function FileLink({ file }: { file: CommentFile }) {
  const inner = (
    <>
      {uiIcon('file')}
      <span className="ui-comment-item__file-name">{file.name}</span>
      {file.size != null && <i className="ui-tabular">{file.size}</i>}
    </>
  );
  return file.href ? (
    <a href={file.href} className="ui-comment-item__file">
      {inner}
    </a>
  ) : (
    <span className="ui-comment-item__file">{inner}</span>
  );
}
