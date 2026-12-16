import { useId, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/indicators.css';
import { groupNumber } from '../../lib/ui/number-text';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 가로 막대 측정기 (Linear meter): one value against a limit or a target on a straight track, the value in tabular figures and a
    note that says the limit or target. Registry: `linear-meter` in src/lib/ui/topics/indicators.ts. */
export interface LinearMeterProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Stacked puts the name over the track; inline puts name, track and value on one line (a meter list's rows). */
  layout?: 'stacked' | 'inline';
  /** Whether `max` is a limit not to pass or a target to reach. */
  bound?: 'limit' | 'target';
  /** Past the limit (the fill turns the danger colour) or at the target (the note takes a tick). Left out, it follows
      from the value: over a limit when `value > max`, at a target when `value >= max`. */
  state?: 'under' | 'over';
  /** The value, in `unit`. */
  value: number;
  /** The limit or the target, in `unit`. */
  max: number;
  /** The value at the track's right end, in `unit`. */
  scale?: number;
  /** The unit after the value and the limit (%, m, 장). The value and the limit are grouped by threes (12,480). */
  unit?: string;
  /** The words of the note under the track, in place of the bound's (한도 60%). The sign before them (past a limit, at
      a target) stays. A string is also read after the value; other content leaves the bound's words there. */
  note?: ReactNode;
  /** The name. A string is also the meter's accessible name; other content names it by reference, unless the caller
      gives `aria-label` or `aria-labelledby`. */
  children?: ReactNode;
}

/** The note's words, as the registry writes them: the bound and its value, and whether it is passed or reached. */
export const meterWords = (bound: string, over: boolean, max: string): string =>
  `${bound === 'target' ? '목표' : '한도'} ${max}${over ? (bound === 'target' ? ' 도달' : ' 초과') : ''}`;

export function LinearMeter({
  layout = 'stacked',
  bound = 'limit',
  state,
  value,
  max,
  scale = 100,
  unit = '',
  note,
  children,
  className,
  style,
  ...rest
}: LinearMeterProps) {
  const id = useId();
  const at = state ?? ((bound === 'target' ? value >= max : value > max) ? 'over' : 'under');
  const over = at === 'over';
  const words = meterWords(bound, over, `${groupNumber(max)}${unit}`);
  const own = note != null && note !== '' ? note : undefined;
  const said = typeof own === 'string' ? own : words;
  const named = typeof children === 'string';
  // A name the caller gives wins over the label's.
  const byRef = !named && rest['aria-label'] == null && rest['aria-labelledby'] == null;
  return (
    <div
      className={cx('ui-linear-meter', className)}
      {...dataProps({ layout, bound, state: at })}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={scale}
      aria-valuenow={value}
      aria-valuetext={`${groupNumber(value)}${unit}, ${said}`}
      {...(named ? { 'aria-label': children } : byRef ? { 'aria-labelledby': id } : {})}
      style={
        {
          '--_at': `${Math.min(100, (value / scale) * 100)}%`,
          '--_max': `${(max / scale) * 100}%`,
          ...style,
        } as CSSProperties
      }
      {...rest}
    >
      <span className="ui-linear-meter__label" {...(byRef ? { id } : {})}>
        {children}
      </span>
      <span className="ui-linear-meter__track" aria-hidden="true">
        <i className="ui-linear-meter__fill" />
        <i className="ui-linear-meter__limit" />
      </span>
      <b className="ui-linear-meter__value ui-tabular">{`${groupNumber(value)}${unit}`}</b>
      <small className="ui-linear-meter__note">
        {over && uiIcon(bound === 'target' ? 'check-circle' : 'x-circle', 's')}
        {own ?? words}
      </small>
    </div>
  );
}
