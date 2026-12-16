import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/indicators.css';
import { cx, dataProps } from '../../lib/ui/react';
import { LinearMeter } from '../linear-meter/LinearMeter';

/** One row: a value against its limit or target, drawn as an inline linear meter. */
export interface MeterRow {
  /** Kept across renders; the index when left out. */
  id?: string;
  /** The name. */
  label: ReactNode;
  value: number;
  max: number;
  scale?: number;
  unit?: string;
  /** A limit (the default, as the registry's rows) or a target. */
  bound?: 'limit' | 'target';
  /** Left out, it follows from the value, as LinearMeter's does. */
  state?: 'under' | 'over';
  /** The note's words in place of the bound's, as LinearMeter's `note`. */
  note?: ReactNode;
  /** Where the row goes: the row is a link around its meter (a page that shows the value in detail). */
  href?: string;
  /** The row's own data attributes (`'data-id': 'far'`), written on its <li>. */
  [data: `data-${string}`]: string | number | boolean | undefined;
}

/** 측정기 목록 (Meter list): several values against their limits, the names, tracks and values lined up in columns.
    Registry: `meter-list` in src/lib/ui/topics/indicators.ts. */
export interface MeterListProps extends Omit<HTMLAttributes<HTMLUListElement>, 'children'> {
  density?: 'regular' | 'compact';
  /** The rows, top to bottom. */
  items: MeterRow[];
}

export function MeterList({ density = 'regular', items, className, ...rest }: MeterListProps) {
  return (
    <ul className={cx('ui-meter-list', className)} {...dataProps({ density })} {...rest}>
      {items.map(({ id, label, bound = 'limit', href, ...row }, i) => {
        const { value, max, scale, unit, state, note, ...more } = row;
        // only the row's data-* go on the <li>; any other key of a loosely typed row is left
        const data = Object.fromEntries(
          Object.entries(more).filter(([k]) => k.startsWith('data-')),
        );
        const meter = (
          <LinearMeter layout="inline" bound={bound} {...{ value, max, scale, unit, state, note }}>
            {label}
          </LinearMeter>
        );
        return (
          <li key={id ?? String(i)} {...data}>
            {href !== undefined ? (
              // a link takes its name from its content, where a meter gives its value, not its name: name it
              <a
                className="ui-meter-list__link"
                href={href}
                {...(typeof label === 'string' ? { 'aria-label': label } : {})}
              >
                {meter}
              </a>
            ) : (
              meter
            )}
          </li>
        );
      })}
    </ul>
  );
}
