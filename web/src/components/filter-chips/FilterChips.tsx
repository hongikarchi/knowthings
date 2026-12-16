import { useState, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/search.css';
import { cx, dataProps } from '../../lib/ui/react';
import { Chip } from '../chip/Chip';

/** One condition: a value, and what is shown for it (the value itself when left out). */
export type FilterChipOption = string | { value: string; label?: ReactNode };

/** 필터 칩 (Filter chips): conditions pressed on and off to narrow a list. Registry: `filter-chips` in
    src/lib/ui/topics/search.ts. The root is a group: give it an `aria-label`. The count of what is left belongs to the
    list the chips narrow, not to this part. */
export interface FilterChipsProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange' | 'defaultValue'
> {
  /** `single` keeps at most one condition on. */
  selection?: 'multi' | 'single';
  /** Too many for the width: wrap to a new line, or scroll sideways in one. */
  overflow?: 'wrap' | 'scroll';
  /** The conditions. */
  options: FilterChipOption[];
  /** The values that are on. Given, the chips are controlled; left out, they keep their own from `defaultValue`. */
  value?: string[];
  defaultValue?: string[];
  /** Called with the values that are on after a press or a clear. */
  onChange?: (value: string[]) => void;
  /** The clear button's text. */
  clearLabel?: ReactNode;
}

const valueOf = (o: FilterChipOption) => (typeof o === 'string' ? o : o.value);
const labelOf = (o: FilterChipOption) => (typeof o === 'string' ? o : (o.label ?? o.value));

export function FilterChips({
  selection = 'multi',
  overflow = 'wrap',
  options,
  value,
  defaultValue = [],
  onChange,
  clearLabel = '지우기',
  className,
  ...rest
}: FilterChipsProps) {
  const [own, setOwn] = useState(defaultValue);
  const on = value ?? own;
  const set = (next: string[]) => {
    if (value === undefined) setOwn(next);
    onChange?.(next);
  };
  return (
    <div
      className={cx('ui-filter-chips', className)}
      {...dataProps({ selection, overflow })}
      role="group"
      {...rest}
    >
      {options.map((o) => {
        const v = valueOf(o);
        const picked = on.includes(v);
        return (
          <Chip
            key={v}
            type="filter"
            data-value={v}
            selected={picked ? 'true' : 'false'}
            onSelectedChange={(s) =>
              set(
                s === 'true'
                  ? selection === 'single'
                    ? [v]
                    : [...on, v]
                  : on.filter((x) => x !== v),
              )
            }
          >
            {labelOf(o)}
          </Chip>
        );
      })}
      <button
        type="button"
        className="ui-filter-chips__clear"
        hidden={!on.length}
        onClick={() => set([])}
      >
        {clearLabel}
      </button>
    </div>
  );
}
