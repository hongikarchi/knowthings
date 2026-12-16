import { useId, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/loading.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 프로그레스 바 (Progress bar): how far a piece of work has come. Registry: `progress-bar` in
    src/lib/ui/topics/loading.ts. The bar is a real `<progress>` named by the label. `value` (0 to 100) is the
    `<progress>`'s own and drives both the bar and the number; with `type="indeterminate"` there is neither. */
export interface ProgressBarProps extends HTMLAttributes<HTMLDivElement> {
  type?: 'determinate' | 'indeterminate';
  size?: 'm' | 's';
  /** How far, 0 to 100. */
  value?: number;
  /** What is in progress. */
  children?: ReactNode;
}

export function ProgressBar({
  type = 'determinate',
  size = 'm',
  value = 0,
  children,
  className,
  ...rest
}: ProgressBarProps) {
  const labelId = useId();
  const known = type === 'determinate';
  const at = Math.max(0, Math.min(100, value));
  return (
    <div className={cx('ui-progress-bar', className)} {...dataProps({ type, size })} {...rest}>
      <span className="ui-progress-bar__label" id={labelId}>
        {children}
      </span>
      {known && <output className="ui-progress-bar__value">{Math.round(at)}%</output>}
      <progress max={100} value={known ? at : undefined} aria-labelledby={labelId} />
    </div>
  );
}
