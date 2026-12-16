import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import { dataProps } from '../../lib/ui/react';

/** 라디오 버튼 (Radio button): one of two to five, only one chosen. Registry: `radio` in src/lib/ui/topics/form.ts.
    The root is a label around the input: `className`, `ref`, handlers and `aria-*` go to the input. Radios of one
    group share a `name`; put them in a `role="radiogroup"` with a name of its own. */
export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** The input's own: given, the radio is controlled and the root's data-checked follows it. Left out, the browser
      keeps the group's choice from `defaultChecked` (a radio hears no event when a sibling takes the choice), and
      data-checked stays the first value; the look follows the input itself. */
  checked?: boolean;
  /** A shown state, for pictures; on a live screen hover and focus come from CSS. `disabled` also disables the input. */
  state?: 'default' | 'hover' | 'focus' | 'disabled';
  ref?: Ref<HTMLInputElement>;
  /** The label beside the dot. */
  children?: ReactNode;
}

export function Radio({
  checked,
  defaultChecked = false,
  state = 'default',
  disabled,
  children,
  ...rest
}: RadioProps) {
  const on = checked ?? defaultChecked;
  return (
    <label className="ui-radio" {...dataProps({ checked: String(on), state })}>
      <input
        type="radio"
        {...(checked === undefined ? { defaultChecked } : { checked })}
        disabled={disabled || state === 'disabled'}
        {...rest}
      />
      <span className="ui-radio__dot"></span>
      {children !== undefined && <span>{children}</span>}
    </label>
  );
}
