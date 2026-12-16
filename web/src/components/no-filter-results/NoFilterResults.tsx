import { Fragment, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/empty.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 거른 결과 없음 (No filter results): nothing passes the filters that are on; it names them and offers to clear
    them. Registry: `no-filter-results` in src/lib/ui/topics/empty.ts. */
export interface NoFilterResultsProps extends HTMLAttributes<HTMLDivElement> {
  layout?: 'row' | 'stack';
  /** The names of the filters that are on (단면, A3), shown in bold after 켜 둔 조건. */
  activeFilters?: ReactNode[];
  /** The one action, usually a secondary `Button` of size `s` that clears the filters. */
  action?: ReactNode;
  /** The line: that nothing matches. */
  children?: ReactNode;
}

export function NoFilterResults({
  layout = 'row',
  activeFilters,
  action,
  children,
  className,
  ...rest
}: NoFilterResultsProps) {
  return (
    <div
      className={cx('ui-no-filter-results ui-empty-state', className)}
      {...dataProps({ layout })}
      {...rest}
    >
      <span className="ui-empty-state__icon">{uiIcon('filter')}</span>
      <div className="ui-empty-state__body">
        <p className="ui-empty-state__text">{children}</p>
        {activeFilters !== undefined && activeFilters.length > 0 && (
          <p className="ui-empty-state__note">
            켜 둔 조건
            {activeFilters.map((f, i) => (
              <Fragment key={i}>
                {' '}
                <b>{f}</b>
              </Fragment>
            ))}
          </p>
        )}
        {action !== undefined && <div className="ui-empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
