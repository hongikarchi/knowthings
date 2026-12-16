import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/completion.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 완료 비율 (Completion meter): how many of the tasks are done, as a name, the count and a short bar. Registry:
    `completion-meter` in src/lib/ui/topics/completion.ts. It has no width of its own: in a column it takes the line,
    as a row's trailing part only what it shows. */
export interface CompletionMeterProps extends HTMLAttributes<HTMLDivElement> {
  /** The shown state, for pictures and the Figma variant. Left out, it follows the numbers: `all` once every task is
      done, which adds the tick after the count. */
  state?: 'some' | 'all';
  /** How many are done. */
  done: number;
  /** How many there are. */
  total: number;
  /** The name (오늘 할 일). A string also names the meter for a screen reader. Left out (a row's trailing meter, the
      row's title naming it), give `aria-label`: only the count and the bar are drawn. */
  children?: ReactNode;
}

export function CompletionMeter({
  state,
  done,
  total,
  children,
  className,
  style,
  'aria-label': label,
  ...rest
}: CompletionMeterProps) {
  const at = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div
      className={cx('ui-completion-meter', className)}
      {...dataProps({ state: state ?? (total > 0 && done >= total ? 'all' : 'some') })}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-label={label ?? (typeof children === 'string' ? children : undefined)}
      style={{ '--_at': `${at}%`, ...style } as CSSProperties}
      {...rest}
    >
      {children != null && <b>{children}</b>}
      <span className="ui-completion-meter__count ui-tabular">
        {done}/{total}
      </span>
      <span className="ui-completion-meter__bar"></span>
    </div>
  );
}
