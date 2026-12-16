import {
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import { dataProps } from '../../lib/ui/react';

/** 체크박스 (Checkbox): one of several things that may be chosen together. Registry: `checkbox` in
    src/lib/ui/topics/form.ts. The root is a label around the input: `className`, `ref`, handlers and `aria-*` go to
    the input. */
export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** The input's own: given, the checkbox is controlled; left out, it keeps its own state from `defaultChecked`. The
      root's data-checked is written from it. */
  checked?: boolean;
  /** Part of a group is chosen (a "check all" over a partly chosen list). Wins over `checked` in the look. */
  indeterminate?: boolean;
  /** A shown state, for pictures; on a live screen hover and focus come from CSS. `disabled` also disables the input. */
  state?: 'default' | 'hover' | 'focus' | 'disabled';
  ref?: Ref<HTMLInputElement>;
  /** The label beside the box. */
  children?: ReactNode;
}

export function Checkbox({
  checked,
  defaultChecked = false,
  indeterminate = false,
  state = 'default',
  disabled,
  onChange,
  ref,
  children,
  ...rest
}: CheckboxProps) {
  const [own, setOwn] = useState(defaultChecked);
  const on = checked ?? own;
  return (
    <label
      className="ui-checkbox"
      {...dataProps({ checked: indeterminate ? 'indeterminate' : String(on), state })}
    >
      <input
        type="checkbox"
        ref={(el) => {
          // indeterminate is a property of the element, not an attribute
          if (el) el.indeterminate = indeterminate;
          if (typeof ref === 'function') ref(el);
          else if (ref) ref.current = el;
        }}
        checked={on}
        disabled={disabled || state === 'disabled'}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          if (checked === undefined) setOwn(e.target.checked);
          onChange?.(e);
        }}
        {...rest}
      />
      <span className="ui-checkbox__box"></span>
      {children !== undefined && <span>{children}</span>}
    </label>
  );
}
