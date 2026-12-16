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

/** 스위치 (Switch): turns one thing on or off, at once and with no saving. Registry: `switch` in
    src/lib/ui/topics/form.ts. The root is a label around an `<input type="checkbox" role="switch">`: `className`,
    `ref`, handlers and `aria-*` go to the input. */
export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'> {
  /** The input's own: given, the switch is controlled; left out, it keeps its own state from `defaultChecked`. The
      root's data-checked is written from it. */
  checked?: boolean;
  /** A shown state, for pictures; on a live screen hover and focus come from CSS. `disabled` also disables the input. */
  state?: 'default' | 'hover' | 'focus' | 'disabled';
  ref?: Ref<HTMLInputElement>;
  /** The label beside the track. */
  children?: ReactNode;
}

export function Switch({
  checked,
  defaultChecked = false,
  state = 'default',
  disabled,
  onChange,
  children,
  ...rest
}: SwitchProps) {
  const [own, setOwn] = useState(defaultChecked);
  const on = checked ?? own;
  return (
    <label className="ui-switch" {...dataProps({ checked: String(on), state })}>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={disabled || state === 'disabled'}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          if (checked === undefined) setOwn(e.target.checked);
          onChange?.(e);
        }}
        {...rest}
      />
      <span className="ui-switch__track"></span>
      {children !== undefined && <span>{children}</span>}
    </label>
  );
}
