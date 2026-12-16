import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/empty.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 검색 결과 없음 (No search results): nothing matches the words searched for. Registry: `no-search-results` in
    src/lib/ui/topics/empty.ts. */
export interface NoSearchResultsProps extends HTMLAttributes<HTMLDivElement> {
  layout?: 'row' | 'stack';
  /** The words searched for, given back in quotes at the start of the line (cut short when long). */
  query?: ReactNode;
  /** A quiet line under the message: what to try next. */
  note?: ReactNode;
  /** The one action, usually a secondary `Button` of size `s` that clears the search. */
  action?: ReactNode;
  /** The rest of the line, after the words searched for. */
  children?: ReactNode;
}

export function NoSearchResults({
  layout = 'row',
  query,
  note,
  action,
  children,
  className,
  ...rest
}: NoSearchResultsProps) {
  return (
    <div
      className={cx('ui-no-search-results ui-empty-state', className)}
      {...dataProps({ layout })}
      {...rest}
    >
      <span className="ui-empty-state__icon">{uiIcon('search')}</span>
      <div className="ui-empty-state__body">
        <p className="ui-empty-state__text">
          {query !== undefined && <b>‘{query}’</b>}
          {query !== undefined && children !== undefined && ' '}
          {children}
        </p>
        {note !== undefined && <p className="ui-empty-state__note">{note}</p>}
        {action !== undefined && <div className="ui-empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
