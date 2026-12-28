import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import '../../lib/ui/topics/ai.css';
import { uiIcon } from '../../lib/ui/react';
import './AskBox.css';

export interface AskBoxProps {
  /** What the box holds when it is first drawn: a project to ask about, a question to ask again. */
  draft?: string;
  placeholder: string;
  /** An answer is being written: the next question can be typed, not sent. */
  busy?: boolean;
  disabled?: boolean;
  /** One line high until more is typed, the button beside the words. */
  oneLine?: boolean;
  /** The person began to type a question. */
  onBegin?: () => void;
  onAsk: (question: string) => void;
}

/** Enter sends; with Shift it starts a new line. An Enter that ends a Korean letter being typed does neither. */
export const sends = (e: { key: string; shiftKey: boolean; isComposing: boolean }): boolean =>
  e.key === 'Enter' && !e.shiftKey && !e.isComposing;

/** The question box: the design system's prompt input (its look only: the preset has no React part for it). */
export function AskBox({
  draft = '',
  placeholder,
  busy,
  disabled,
  oneLine,
  onBegin,
  onAsk,
}: AskBoxProps) {
  const [text, setText] = useState(draft);
  const begun = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const ready = !!text.trim() && !busy && !disabled;

  useLayoutEffect(() => field.current?.setSelectionRange(draft.length, draft.length), [draft]);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const ask = () => {
    if (!ready) return;
    onAsk(text.trim());
    setText('');
    begun.current = false;
  };
  return (
    <form
      className="ui-prompt-input kt-ask-box"
      data-one-line={oneLine}
      onSubmit={(e) => {
        e.preventDefault();
        ask();
      }}
    >
      <textarea
        ref={field}
        rows={1}
        autoFocus
        aria-label="질문"
        placeholder={placeholder}
        disabled={disabled}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (!begun.current) onBegin?.();
          begun.current = true;
        }}
        onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
          const { key, shiftKey } = e;
          if (!sends({ key, shiftKey, isComposing: e.nativeEvent.isComposing })) return;
          e.preventDefault();
          ask();
        }}
      />
      <div className="ui-prompt-input__foot">
        <span className="ui-prompt-input__say">{busy ? '답을 쓰는 중입니다' : ''}</span>
        <button
          type="submit"
          className="ui-prompt-input__send"
          aria-label="묻기"
          title="묻기"
          disabled={!ready}
        >
          {uiIcon('arrow-up')}
        </button>
      </div>
    </form>
  );
}
