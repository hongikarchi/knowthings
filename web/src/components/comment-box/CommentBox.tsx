import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import '../../lib/ui/topics/content.css';
import { askedName, matching, putName, type CommentName } from '../../lib/ui/mention';
import { cx, dataProps } from '../../lib/ui/react';
import { Button } from '../button/Button';

export type { CommentName };

/** 댓글 쓰는 칸 (Comment box): one line while it is not used; taken, it grows to three and shows its tools and its send
    button, and it grows with the text. It goes back to one line when it is left empty. `@` opens the list of `names`,
    chosen with the arrows and Enter or with the pointer. Ctrl+Enter (⌘+Enter) sends.
    Registry: `comment-box` in src/lib/ui/topics/content.ts. */
export interface CommentBoxProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'children' | 'defaultValue'
> {
  /** How it starts: `rest` is the one line; `open` is ready to write in, for a reply just asked for. */
  state?: 'rest' | 'open';
  /** What a screen reader calls the field. */
  label?: string;
  placeholder?: string;
  /** The text, when the page keeps it. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (text: string) => void;
  /** Sends the text. The box empties itself; when a promise is returned it waits, and keeps the text if it fails. */
  onSend?: (text: string) => void | Promise<unknown>;
  /** With it there is a button that gives up, and Esc does the same: for a reply, or for changing what was written. */
  onCancel?: () => void;
  sendLabel?: string;
  cancelLabel?: string;
  /** Who can be named after `@`. */
  names?: CommentName[];
  /** What a screen reader calls the list of names. */
  namesLabel?: string;
  /** At the start of the foot: Buttons with an icon only, size `s`. */
  tools?: ReactNode;
  /** Puts the keyboard in the field when it appears. */
  autoFocus?: boolean;
}

export function CommentBox({
  state = 'rest',
  label = '댓글',
  placeholder = '댓글 쓰기',
  value,
  defaultValue = '',
  onValueChange,
  onSend,
  onCancel,
  sendLabel = '보내기',
  cancelLabel = '취소',
  names = [],
  namesLabel = '이름 고르기',
  tools,
  autoFocus,
  className,
  onFocus,
  onBlur,
  ...rest
}: CommentBoxProps) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);
  const [own, setOwn] = useState(defaultValue);
  const text = value ?? own;
  const [used, setUsed] = useState(state !== 'rest');
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [above, setAbove] = useState(false);

  const open = used || text !== '';
  const found = asked === null ? [] : matching(names, asked);
  const listed = found.length > 0;

  const write = (next: string) => {
    if (value === undefined) setOwn(next);
    onValueChange?.(next);
  };
  /** Whether a name is being asked for where the caret is. */
  const ask = () => {
    const el = field.current;
    if (!el) return;
    const q = el.selectionStart === el.selectionEnd ? askedName(el.value, el.selectionStart) : null;
    if (q !== asked) setAt(0);
    if (q !== null && asked === null) setAbove(roomBelow(el) < 220);
    setAsked(q);
  };
  const choose = (name: CommentName) => {
    const el = field.current;
    if (!el) return;
    const put = putName(text, el.selectionStart, name.name);
    caret.current = put.caret;
    write(put.text);
    setAsked(null);
    el.focus();
  };
  // a name was put in the middle of the text: the caret goes after it, once the field has the new text
  useLayoutEffect(() => {
    if (caret.current === null) return;
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const send = async () => {
    if (!text.trim() || busy || !onSend) return;
    setAsked(null);
    const answer = onSend(text.trim());
    if (answer) {
      setBusy(true);
      try {
        await answer;
      } catch {
        return; // the page says what went wrong; the text stays to be sent again
      } finally {
        setBusy(false);
      }
    }
    write('');
  };

  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // a Korean syllable still being put together takes its own Enter and arrows
    if (e.nativeEvent.isComposing) return;
    if (listed && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setAt((at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
    } else if (listed && (e.key === 'Enter' || e.key === 'Tab') && !e.ctrlKey && !e.metaKey) {
      choose(found[at]!);
    } else if (listed && e.key === 'Escape') {
      setAsked(null);
      e.stopPropagation(); // a panel or a dialog around it stays open
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      void send();
    } else if (e.key === 'Escape' && onCancel) {
      onCancel();
      e.stopPropagation();
    } else return;
    e.preventDefault();
  };

  return (
    <div
      className={cx('ui-comment-box', className)}
      {...dataProps({ state: open ? 'open' : 'rest' })}
      onFocus={(e: FocusEvent<HTMLDivElement>) => {
        setUsed(true);
        onFocus?.(e);
      }}
      onBlur={(e: FocusEvent<HTMLDivElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setUsed(false);
          setAsked(null);
        }
        onBlur?.(e);
      }}
      {...rest}
    >
      <textarea
        ref={field}
        rows={1}
        aria-label={label}
        aria-autocomplete={names.length > 0 ? 'list' : undefined}
        aria-controls={listed ? `${id}-names` : undefined}
        aria-activedescendant={listed ? `${id}-${at}` : undefined}
        placeholder={placeholder}
        value={text}
        // the page asked for it: a reply's box appears where 답글 was pressed
        autoFocus={autoFocus}
        readOnly={busy}
        onChange={(e) => {
          write(e.target.value);
          ask();
        }}
        onSelect={ask}
        onKeyDown={keys}
      />
      <div className="ui-comment-box__foot">
        {tools}
        <span className="ui-comment-box__answers">
          {onCancel && (
            <Button variant="secondary" size="s" onClick={onCancel}>
              {cancelLabel}
            </Button>
          )}
          <Button
            variant="primary"
            size="s"
            title={`${sendLabel} (Ctrl+Enter)`}
            disabled={!text.trim() || busy}
            onClick={() => void send()}
          >
            {sendLabel}
          </Button>
        </span>
      </div>
      {listed && (
        <div
          className="ui-float"
          id={`${id}-names`}
          role="listbox"
          aria-label={namesLabel}
          {...(above ? { 'data-side': 'top' } : {})}
          // the keyboard stays in the field while a name is pressed
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
        >
          {found.map((n, i) => (
            <div
              key={n.id ?? n.name}
              id={`${id}-${i}`}
              className="ui-opt"
              role="option"
              aria-selected={i === at}
              ref={i === at ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined}
              onClick={() => choose(n)}
            >
              <span className="ui-avatar" data-size="s" aria-hidden="true">
                {n.avatar ?? [...n.name][0]}
              </span>
              {n.name}
              {n.note != null && <span className="ui-comment-box__note">{n.note}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** How much is seen under an element, in whatever scrolls or cuts around it. */
function roomBelow(el: HTMLElement): number {
  let end = window.innerHeight;
  for (let p = el.parentElement; p; p = p.parentElement)
    if (getComputedStyle(p).overflowY !== 'visible')
      end = Math.min(end, p.getBoundingClientRect().bottom);
  return end - el.getBoundingClientRect().bottom;
}
