import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import '../../lib/ui/topics/ai.css';
import type { Citation, Sentence } from '../../lib/reader-types';
import { cx } from '../../lib/ui/react';
import { documentWords } from '../../lib/words';
import { Tag } from '../tag/Tag';
import './AnswerView.css';

export interface AnswerViewProps {
  sentences: Sentence[];
  /** More sentences may come. Those that do flow in, one after the other. */
  writing?: boolean;
  /** A source number was pressed: the sentence's citation, with its quote when it has one. */
  onCite: (citation: Citation) => void;
}

/** Once the answer is complete, what has not flowed in yet does so within this time. */
const REST_MS = 500;

/** An answer: its sentences with the numbers of their sources, and the quotes set apart under them. */
export function AnswerView({ sentences, writing = false, onCite }: AnswerViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const [from] = useState(writing ? sentences.length : Infinity);
  const begun = useRef(from);
  const count = sentences.length;

  useLayoutEffect(() => {
    const { children } = root.current!;
    for (; begun.current < count; begun.current++) {
      // a sentence goes on where the one before it ends
      const waits = children[begun.current - 1]
        ?.getAnimations({ subtree: true })
        .map((a) => Number(a.effect!.getComputedTiming().delay) - Number(a.currentTime));
      const wait = Math.max(0, ...(waits ?? []));
      (children[begun.current] as HTMLElement).style.setProperty('--wait', `${wait}ms`);
    }
    if (writing) return;
    const flow = root.current!.getAnimations({ subtree: true });
    const rest = Math.max(
      0,
      ...flow.map((a) => Number(a.effect!.getComputedTiming().endTime) - Number(a.currentTime)),
    );
    if (rest > REST_MS) flow.forEach((a) => a.updatePlaybackRate(rest / REST_MS));
  }, [count, writing]);

  return (
    <div ref={root} className="ui-citations kt-answer">
      <Sentences sentences={sentences} from={from} onCite={onCite} />
    </div>
  );
}

/** The sentences. From the one numbered `from` on, they are in pieces that appear one after the other. */
export function Sentences({
  sentences,
  from,
  onCite,
}: Pick<AnswerViewProps, 'sentences' | 'onCite'> & { from: number }) {
  return sentences.map((s, i) => {
    const flows = i >= from;
    let nth = 0;
    const piece = (className?: string) =>
      flows
        ? {
            className: cx('kt-answer__piece', className),
            style: { '--nth': nth++ } as CSSProperties,
          }
        : { className };
    const text = documentWords(s.text);
    return (
      <div key={i} className="kt-answer__sentence">
        <p>
          {flows
            ? text.split(/(\s+)/).map((word, k) =>
                k % 2 ? (
                  word
                ) : (
                  <span key={k} {...piece()}>
                    {word}
                  </span>
                ),
              )
            : text}
          {s.citations.map((c) => (
            <button
              key={c.source}
              type="button"
              {...piece('ui-citations__mark')}
              aria-label={`출처 ${c.source} 열기`}
              title={`출처 ${c.source} 열기`}
              onClick={() => onCite(c)}
            >
              {c.source}
            </button>
          ))}
          {!s.checked && (
            <span {...piece()}>
              {' '}
              <Tag tone="warn">원문에서 확인하지 못함</Tag>
            </span>
          )}
        </p>
        {s.citations.map(
          (c) =>
            c.quote && (
              <blockquote key={c.source} {...piece()}>
                “{documentWords(c.quote.text)}”
              </blockquote>
            ),
        )}
      </div>
    );
  });
}
