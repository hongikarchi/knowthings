import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/loading.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** 버튼 로딩 (Button loading): a button that shows its own wait. Registry: `button-loading` in
    src/lib/ui/topics/loading.ts. `state` is the caller's, who knows when the work ends: `loading` while it runs,
    `success` for a moment after, then `default`. While not `default` a press does nothing and the button is named
    by `busyLabel` or `doneLabel`. `type` is the catalogue's (`replace`: the spinner in place of the label;
    `inline`: the spinner with `busyLabel`); the element is always `type="button"`. */
export interface ButtonLoadingProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  type?: 'replace' | 'inline';
  state?: 'default' | 'loading' | 'success';
  /** `danger` for a delete's 프로젝트에 저장: it stays the filled red button (the Button's `danger-filled`), the final
      confirmation's button while it writes. */
  variant?: 'primary' | 'secondary' | 'danger';
  /** Said while it runs (`저장 중`); shown beside the spinner with `type="inline"`. */
  busyLabel?: ReactNode;
  /** Said when it is done (`저장됨`); shown beside the tick with `type="inline"`. */
  doneLabel?: ReactNode;
  /** The label. */
  children?: ReactNode;
}

export function ButtonLoading({
  type = 'replace',
  state = 'default',
  variant = 'primary',
  busyLabel,
  doneLabel,
  children,
  className,
  onClick,
  ...rest
}: ButtonLoadingProps) {
  const inline = type === 'inline';
  const said = state === 'loading' ? (busyLabel ?? '처리 중') : (doneLabel ?? '마침');
  return (
    <button
      type="button"
      className={cx('ui-button-loading ui-button', className)}
      {...dataProps({ variant, type, state })}
      aria-busy={state === 'loading' || undefined}
      aria-label={state !== 'default' && typeof said === 'string' ? said : undefined}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        if (state === 'default') onClick?.(e);
      }}
      {...rest}
    >
      <span className="ui-button-loading__label">{children}</span>
      <span className="ui-button-loading__busy" aria-hidden="true">
        <span className="ui-spinner" data-size="s" />
        {inline && busyLabel}
      </span>
      <span className="ui-button-loading__done" aria-hidden="true">
        {uiIcon('check')}
        {inline && doneLabel}
      </span>
    </button>
  );
}
