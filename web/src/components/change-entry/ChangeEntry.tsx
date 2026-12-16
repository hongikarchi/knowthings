import { useState, type DetailsHTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/list-views.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** One field of a change: its name, the value before and the value after. An empty value is drawn as a dash by the
    stylesheet. */
export interface ChangeField {
  /** Kept across renders; the index when left out. */
  id?: string;
  /** The field's name. */
  label: ReactNode;
  before?: ReactNode;
  after?: ReactNode;
  /** Set both values in mono (a code, a scale). */
  mono?: boolean;
}

/** 변경 기록 한 줄 (Change entry): one change of one thing, who made it and when, then per field the value before and
    after; the fields fold away under the head. Registry: `change-entry` in src/lib/ui/topics/list-views.ts. */
export interface ChangeEntryProps extends Omit<
  DetailsHTMLAttributes<HTMLElement>,
  'children' | 'open' | 'onToggle'
> {
  /** Inline puts before, an arrow and after on one line; stacked puts them on two lines, signed − and +. */
  layout?: 'inline' | 'stacked';
  /** Whether the fields are shown. Given, the entry is controlled; left out, it keeps its own state. */
  expanded?: 'true' | 'false';
  /** The first value of `expanded` when the entry keeps its own state. */
  defaultExpanded?: 'true' | 'false';
  /** Called with the new value when the head is pressed. */
  onExpandedChange?: (expanded: 'true' | 'false') => void;
  /** A shown state of the head, for pictures; on a live screen hover comes from CSS. */
  state?: 'default' | 'hover';
  /** Who made the change, as a short mark (an initial) in a round chip; by default the first letter of a string
      `author`. */
  who?: ReactNode;
  /** The name of who made the change. */
  author: ReactNode;
  /** When, as shown. */
  time?: ReactNode;
  /** When, machine-readable (`2026-12-14T15:20`), for the time element. */
  dateTime?: string;
  /** The fields that changed. */
  fields: ChangeField[];
  /** The words of the field count in the head. */
  countLabel?: (count: number) => ReactNode;
}

const Value = ({
  side,
  value,
  mono,
}: {
  side: 'before' | 'after';
  value: ReactNode;
  mono?: boolean;
}) => {
  const El = side === 'before' ? 'del' : 'ins';
  return (
    <>
      <span className="ui-vh">{side === 'before' ? '전 ' : '후 '}</span>
      <El className={cx(`ui-change-entry__${side}`, mono && 'ui-mono')}>{value}</El>
    </>
  );
};

export function ChangeEntry({
  layout = 'inline',
  expanded,
  defaultExpanded = 'true',
  onExpandedChange,
  state = 'default',
  who,
  author,
  time,
  dateTime,
  fields,
  countLabel = (n) => `필드 ${n}개`,
  className,
  ...rest
}: ChangeEntryProps) {
  const [own, setOwn] = useState(defaultExpanded);
  const open = expanded ?? own;
  const mark = who ?? (typeof author === 'string' ? [...author][0] : null);
  return (
    <details
      className={cx('ui-change-entry', className)}
      {...dataProps({ layout, expanded: open, state })}
      open={open === 'true'}
      {...rest}
    >
      <summary
        className="ui-change-entry__head"
        {...(state === 'hover' ? { 'data-state': 'hover' } : {})}
        onClick={(e) => {
          // The open attribute is React's: the browser's own toggle is stopped and the state decides.
          e.preventDefault();
          const next = open === 'true' ? 'false' : 'true';
          if (expanded === undefined) setOwn(next);
          onExpandedChange?.(next);
        }}
      >
        <span className="ui-change-entry__who" aria-hidden="true">
          {mark}
        </span>
        <b>{author}</b>
        <span className="ui-change-entry__count">{countLabel(fields.length)}</span>
        {time != null && (
          <time className="ui-change-entry__time" dateTime={dateTime}>
            {time}
          </time>
        )}
        {uiIcon('chevron-down', 's')}
      </summary>
      <dl className="ui-change-entry__fields">
        {fields.map((f, i) => (
          <div key={f.id ?? String(i)} className="ui-change-entry__field">
            <dt>{f.label}</dt>
            <dd>
              {layout === 'stacked' ? (
                <>
                  <span className="ui-change-entry__line">
                    <i aria-hidden="true">−</i>
                    <Value side="before" value={f.before} mono={f.mono} />
                  </span>
                  <span className="ui-change-entry__line">
                    <i aria-hidden="true">+</i>
                    <Value side="after" value={f.after} mono={f.mono} />
                  </span>
                </>
              ) : (
                <>
                  <Value side="before" value={f.before} mono={f.mono} />
                  {uiIcon('arrow-right', 's')}
                  <Value side="after" value={f.after} mono={f.mono} />
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
