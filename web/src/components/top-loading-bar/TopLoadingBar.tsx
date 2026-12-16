import { useEffect, useState, type CSSProperties, type HTMLAttributes } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/loading.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 상단 로딩 바 (Top loading bar): a thin line at the top of the window while a screen loads. Registry:
    `top-loading-bar` in src/lib/ui/topics/loading.ts. It is fixed to the top of the window (loading.css).
    `state` is the caller's: while `loading` it creeps towards the end without reaching it, unless `value` (0 to
    100) says how far; at `done` it fills and fades. It has no content of its own. */
export interface TopLoadingBarProps extends HTMLAttributes<HTMLDivElement> {
  state?: 'loading' | 'done';
  tone?: 'accent' | 'ink';
  /** How far, 0 to 100, when the caller knows; otherwise it creeps. */
  value?: number;
}

export function TopLoadingBar({
  state = 'loading',
  tone = 'accent',
  value,
  className,
  style,
  ...rest
}: TopLoadingBarProps) {
  const [crept, setCrept] = useState(12);
  useEffect(() => {
    if (state !== 'loading' || value !== undefined) return;
    setCrept(12);
    const t = setInterval(() => setCrept((at) => at + (90 - at) * 0.22), 260);
    return () => clearInterval(t);
  }, [state, value]);
  const at = state === 'done' ? 100 : Math.max(0, Math.min(100, value ?? crept));
  return (
    <div
      className={cx('ui-top-loading-bar', className)}
      {...dataProps({ state, tone })}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(at)}
      aria-label="쪽 불러오는 중"
      style={{ ['--_at' as string]: `${at}%`, ...style } as CSSProperties}
      {...rest}
    >
      <span className="ui-top-loading-bar__fill" />
    </div>
  );
}
