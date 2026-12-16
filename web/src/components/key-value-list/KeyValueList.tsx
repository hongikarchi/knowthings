import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps } from '../../lib/ui/react';

/** One field: its name and its value. */
export interface KeyValueRow {
  /** Kept across renders; the index when left out. */
  id?: string;
  /** The field's name. */
  label: ReactNode;
  /** The value. Left out or empty, it is written as a dash, so a missing field reads as missing. */
  value?: ReactNode;
  /** Set the value in mono: for a code or an identifier only (a scale or a date is a figure, in the text face). */
  mono?: boolean;
}

/** 이름-값 목록 (Key-value list): the fields of one thing, a name and a value per row, the values in one column.
    Registry: `key-value-list` in src/lib/ui/topics/basics.ts. */
export interface KeyValueListProps extends Omit<HTMLAttributes<HTMLDListElement>, 'children'> {
  /** Where the values sit in their column. */
  align?: 'start' | 'end';
  /** A hair line between rows, or none. */
  rules?: 'hair' | 'none';
  density?: 'regular' | 'compact';
  /** `2`: two columns where the list itself is wide enough, read down the first and then down the second; one
      column in the same order where it is narrow. The later half of the fields is the second column's. */
  columns?: '1' | '2';
  /** The fields, top to bottom. */
  items: KeyValueRow[];
}

const isEmpty = (v: ReactNode) => v == null || v === '' || v === false;

export function KeyValueList({
  align = 'start',
  rules = 'hair',
  density = 'regular',
  columns = '1',
  items,
  className,
  ...rest
}: KeyValueListProps) {
  return (
    <dl
      className={cx('ui-key-value-list', className)}
      {...dataProps({ align, rules, density, columns })}
      {...rest}
    >
      {items.map(({ id, label, value, mono }, i) => {
        const empty = isEmpty(value);
        return (
          <div
            key={id ?? String(i)}
            className="ui-key-value-list__row"
            {...(columns === '2' && i >= Math.ceil(items.length / 2) ? { 'data-column': '2' } : {})}
          >
            <dt className="ui-key-value-list__key">{label}</dt>
            <dd
              className={cx('ui-key-value-list__value', mono && !empty && 'ui-mono')}
              {...(empty ? { 'data-empty': '' } : {})}
            >
              {empty ? '–' : value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
