import '../../lib/ui/topics/ai.css';
import type { Citation, Sentence } from '../../lib/reader-types';
import { documentWords } from '../../lib/words';
import { Tag } from '../tag/Tag';
import './AnswerView.css';

export interface AnswerViewProps {
  sentences: Sentence[];
  /** A source number was pressed: the sentence's citation, with its quote when it has one. */
  onCite: (citation: Citation) => void;
}

/** An answer: its sentences with the numbers of their sources, and the quotes set apart under them. */
export function AnswerView({ sentences, onCite }: AnswerViewProps) {
  return (
    <div className="ui-citations kt-answer">
      {sentences.map((s, i) => (
        <div key={i} className="kt-answer__sentence">
          <p>
            {documentWords(s.text)}
            {s.citations.map((c) => (
              <button
                key={c.source}
                type="button"
                className="ui-citations__mark"
                aria-label={`출처 ${c.source} 열기`}
                title={`출처 ${c.source} 열기`}
                onClick={() => onCite(c)}
              >
                {c.source}
              </button>
            ))}
            {!s.checked && (
              <>
                {' '}
                <Tag tone="warn">원문에서 확인하지 못함</Tag>
              </>
            )}
          </p>
          {s.citations.map(
            (c) =>
              c.quote && <blockquote key={c.source}>“{documentWords(c.quote.text)}”</blockquote>,
          )}
        </div>
      ))}
    </div>
  );
}
