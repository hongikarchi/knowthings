import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 큰 숫자 칸 (Stat tile): one figure of a screen, large, with its name, its unit, its change and when it was counted.
    Registry: `stat-tile` in src/lib/ui/topics/basics.ts. */
export interface StatTileProps extends HTMLAttributes<HTMLDivElement> {
  /** Which way the figure moved; drawn as an arrow, or a dash when flat. `none` shows no change, and so does a
      change without its amount (`deltaContent`). */
  delta?: 'up' | 'down' | 'flat' | 'none';
  /** Whether the change is good or bad; only then does it take a colour. */
  tone?: 'neutral' | 'ok' | 'danger';
  size?: 'm' | 's';
  /** `empty`: nothing counted yet; the figure is a dash, and the unit and the change are left out. */
  state?: 'default' | 'empty';
  /** `none`: no box of its own (no edge, ground or corners), for a tile inside a box that is already drawn, such as
      the strip of a StatRow. */
  frame?: 'box' | 'none';
  /** The figure's name. */
  label?: ReactNode;
  /** The unit after the figure (건, 장, %). */
  unit?: ReactNode;
  /** The amount of the change (`+12`), set in tabular figures after the arrow; without it no change is shown. */
  deltaContent?: ReactNode;
  /** What the change is measured against (지난주보다). */
  since?: ReactNode;
  /** When the figure was counted. */
  time?: ReactNode;
  /** The words in place of `time` while nothing is counted. */
  emptyLabel?: ReactNode;
  /** The figure. */
  children?: ReactNode;
}

/** The sign of each change, as the registry's stat tile draws it. */
const signs: Record<string, string> = { up: 'arrow-up', down: 'arrow-down', flat: 'minus' };

export function StatTile({
  delta = 'up',
  tone = 'neutral',
  size = 'm',
  state = 'default',
  frame = 'box',
  label,
  unit,
  deltaContent,
  since,
  time,
  emptyLabel = '아직 센 값 없음',
  children,
  className,
  ...rest
}: StatTileProps) {
  const empty = state === 'empty';
  const sign = signs[delta];
  return (
    <div
      className={cx('ui-stat-tile', className)}
      {...dataProps({ delta, tone, size, state, frame })}
      {...rest}
    >
      <span className="ui-stat-tile__label">{label}</span>
      <span className="ui-stat-tile__value">
        <b className="ui-stat-tile__figure">{empty ? '–' : children}</b>
        {!empty && unit != null && <span className="ui-stat-tile__unit">{unit}</span>}
      </span>
      {!empty && sign && deltaContent != null && (
        <span className="ui-stat-tile__delta">
          {uiIcon(sign)}
          <b className="ui-tabular">{deltaContent}</b>
          {since != null && (
            <>
              {' '}
              <span className="ui-stat-tile__since">{since}</span>
            </>
          )}
        </span>
      )}
      {(empty || time != null) && (
        <span className="ui-stat-tile__time">{empty ? emptyLabel : time}</span>
      )}
    </div>
  );
}
