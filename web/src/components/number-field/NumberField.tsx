import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';
import {
  fitNumber,
  pastComma,
  places,
  plainNumber,
  rangeError,
  settleNumber,
  showNumber,
  tidyNumber,
} from '../../lib/ui/number-text';

/** 숫자 필드 (Number field): takes a number, grouped by threes as it is typed, with its unit after it; a whole number
    unless `decimals` allows places after the point.
    Registry: `number-field` in src/lib/ui/topics/form.ts; what is taken and refused is src/lib/ui/number-text.ts.
    The root is a label around the input: `className`, `ref`, handlers and `aria-*` go to the input; the component's
    own (`value`, `aria-invalid`, `inputMode`) win over the same ones given. `onChange` is called after the text is
    tidied; `onValueChange` gives the number. */
export interface NumberFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'defaultValue' | 'type' | 'min' | 'max' | 'children'
> {
  /** The input element. */
  ref?: Ref<HTMLInputElement>;
  /** A shown state, for pictures; on a live screen hover and focus come from CSS. `error` marks the input invalid
      and shows `helperText` as the error, `disabled` and `readonly` set the input's own. */
  state?: 'default' | 'hover' | 'focus' | 'error' | 'disabled' | 'readonly';
  /** The number. Given, the field is controlled: an edit the parent does not take is undone. null is empty. */
  value?: number | null;
  /** The first number when the field keeps its own. */
  defaultValue?: number | null;
  /** Called with the number (null when empty) each time an edit changes it. */
  onValueChange?: (value: number | null) => void;
  /** How many places may follow the point; 0, the default, takes whole numbers only. */
  decimals?: number;
  /** The smallest number taken; 0 when left out. A minus, `-` or `−`, can be typed only when it is below zero. */
  min?: number;
  /** The largest number taken. */
  max?: number;
  /** The name above the field. */
  label?: ReactNode;
  /** The unit after the number, inside the field (㎡, 원, 개). */
  unit?: ReactNode;
  /** The line below the field; with `state="error"` it says what is wrong. */
  helperText?: ReactNode;
}

export function NumberField({
  state = 'default',
  value,
  defaultValue,
  onValueChange,
  onChange,
  ref,
  decimals: wantedPlaces = 0,
  min,
  max,
  label,
  unit,
  helperText,
  className,
  disabled,
  readOnly,
  onBlur,
  onKeyDown,
  onCompositionStart,
  onCompositionEnd,
  ...rest
}: NumberFieldProps) {
  const decimals = places(wantedPlaces),
    lo = min ?? 0,
    hi = max ?? Infinity;
  const [text, setText] = useState(() =>
    showNumber(value !== undefined ? value : defaultValue, decimals),
  );
  const [refused, setRefused] = useState('');
  const [range, setRange] = useState(() => rangeError(text, lo, hi));
  const input = useRef<HTMLInputElement>(null),
    unitEl = useRef<HTMLSpanElement>(null),
    caret = useRef<number | null>(null),
    composing = useRef(false),
    accepted = useRef(text);
  const [unitWidth, setUnitWidth] = useState(0);
  /* every edit renders again, even when the text comes out the same, so the caret is always put back */
  const [, setEdits] = useState(0);
  const wanted = value === undefined || value === null ? value : fitNumber(value, decimals);

  /* a controlled field shows its value: one changed from outside, or the old one when the parent did not take an edit */
  useEffect(() => {
    if (wanted !== undefined && !composing.current && wanted !== plainNumber(accepted.current)) {
      const shown = showNumber(wanted, decimals);
      accepted.current = shown;
      setText(shown);
      setRange((r) => (r ? rangeError(shown, lo, hi) : r));
    }
  });

  /* new limits re-check a value that is there */
  useEffect(() => {
    setRange((r) =>
      r || plainNumber(accepted.current) !== null ? rangeError(accepted.current, lo, hi) : r,
    );
  }, [lo, hi]);

  /* after regrouping, the caret goes back after the same digit */
  useLayoutEffect(() => {
    const el = input.current;
    if (caret.current !== null && el && el.ownerDocument.activeElement === el)
      el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  /* the digits stop before the unit, however long it is */
  useEffect(() => {
    const el = unitEl.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const fit = () => setUnitWidth(el.getBoundingClientRect().width);
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    fit();
    return () => watch.disconnect();
  }, [unit !== undefined]);

  const take = (raw: string, at: number) => {
    const r = tidyNumber(raw, at, lo, accepted.current, decimals);
    caret.current = r.caret;
    setEdits((n) => n + 1);
    setText(r.text);
    setRefused(r.refused);
    if (r.refused) return;
    const before = plainNumber(accepted.current),
      now = plainNumber(r.text);
    accepted.current = r.text;
    if (range) setRange(rangeError(r.text, lo, hi));
    if (now !== before) onValueChange?.(now);
  };

  const error = state === 'error' || range !== '';
  const message = range || refused;
  return (
    <label
      className="ui-number-field"
      {...dataProps({
        state,
        decimals: decimals ? String(decimals) : undefined,
        min: min === undefined ? undefined : String(min),
        max: max === undefined ? undefined : String(max),
      })}
      style={unitWidth ? ({ '--_unit': `${unitWidth}px` } as CSSProperties) : undefined}
    >
      {label !== undefined && <span className="ui-label">{label}</span>}
      <span className="ui-number-field__box">
        <input
          {...rest}
          ref={(el) => {
            input.current = el;
            if (typeof ref === 'function') ref(el);
            else if (ref) ref.current = el;
          }}
          className={cx('ui-input', className)}
          type="text"
          inputMode={lo < 0 ? 'text' : decimals ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={text}
          data-value={accepted.current.replace(/,/g, '')}
          disabled={disabled || state === 'disabled'}
          readOnly={readOnly || state === 'readonly'}
          aria-invalid={error || undefined}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            if (composing.current) setText(e.target.value);
            else take(e.target.value, e.target.selectionStart ?? e.target.value.length);
            onChange?.(e);
          }}
          onCompositionStart={(e) => {
            composing.current = true;
            onCompositionStart?.(e);
          }}
          onCompositionEnd={(e) => {
            composing.current = false;
            const el = e.currentTarget;
            take(el.value, el.selectionStart ?? el.value.length);
            onCompositionEnd?.(e);
          }}
          onKeyDown={(e) => {
            onKeyDown?.(e);
            const el = e.currentTarget,
              at = el.selectionStart;
            if (!e.defaultPrevented && at !== null && at === el.selectionEnd) {
              const to = pastComma(el.value, at, e.key);
              if (to !== null) el.setSelectionRange(to, to);
            }
          }}
          onBlur={(e) => {
            const settled = settleNumber(text);
            if (settled !== text) {
              accepted.current = settled;
              setText(settled);
            }
            setRange(rangeError(settled, lo, hi));
            setRefused('');
            onBlur?.(e);
          }}
        />
        {unit !== undefined && (
          <span ref={unitEl} className="ui-number-field__unit">
            {unit}
          </span>
        )}
      </span>
      {/* always there, so the live region is in place before a reason is written into it */}
      <span
        className="ui-help"
        aria-live="polite"
        {...(error || message ? { 'data-tone': 'error' } : {})}
      >
        {(error || message) && uiIcon('alert', 's')}
        {message || helperText}
      </span>
    </label>
  );
}
