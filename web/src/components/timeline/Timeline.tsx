import type { OlHTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/list-views.css';
import { cx, dataProps } from '../../lib/ui/react';

/** One thing that happened. */
export interface TimelineEntry {
  /** Kept across renders; the index when left out. */
  id?: string;
  /** When: a date or a time, quiet in tabular figures. */
  time: ReactNode;
  /** What happened. */
  content: ReactNode;
  /** Who did it, as a short mark (an initial) in a round chip after the content; shown on the vertical line only. */
  who?: ReactNode;
}

/** 타임라인 (Timeline): what happened, on one line in time, the latest dot filled. Registry: `timeline` in
    src/lib/ui/topics/list-views.ts. */
export interface TimelineProps extends Omit<OlHTMLAttributes<HTMLOListElement>, 'children'> {
  /** Vertical lists the newest first, downwards; horizontal reads from the oldest at the left to the newest. */
  orientation?: 'vertical' | 'horizontal';
  /** The entries, newest first; the first is marked as the latest. */
  items: TimelineEntry[];
}

export function Timeline({ orientation = 'vertical', items, className, ...rest }: TimelineProps) {
  const across = orientation === 'horizontal';
  const list = items.map((e, i) => ({ e, key: e.id ?? String(i), latest: i === 0 }));
  if (across) list.reverse();
  return (
    <ol className={cx('ui-timeline', className)} {...dataProps({ orientation })} {...rest}>
      {list.map(({ e, key, latest }) => {
        const time = <span className="ui-timeline__time">{e.time}</span>;
        const dot = <i className="ui-timeline__dot" />;
        return (
          <li key={key} {...(latest ? { 'data-latest': '' } : {})}>
            {across ? (
              <>
                {dot}
                {time}
                <span className="ui-timeline__text">{e.content}</span>
              </>
            ) : (
              <>
                {time}
                {dot}
                <span className="ui-timeline__text">
                  {e.content}
                  {e.who != null && <span className="ui-timeline__who">{e.who}</span>}
                </span>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
