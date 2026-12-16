import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';
import { ValueSwatch } from '../value-swatch/ValueSwatch';

/** One colour of the project: its name (`--color-accent`) and the literal it resolves to, which the swatch shows.
    Left without a literal, the swatch shows var(name) as the page resolves it. */
export type ColorOption = string | { name: string; value?: string };

/** 색 고르기 (Color picker): a colour field. The swatch opens a panel with the plane at the value's hue, the hue strip
    and the project's colours; the plane and the strip write a hex literal, a project colour writes var(--name), and
    the text may be typed. Registry: `color-picker` in src/lib/ui/topics/form.ts. `className` and the root's
    attributes go to the root; the input is named by the label. */
export interface ColorPickerProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange' | 'defaultValue'
> {
  /** A shown state, for pictures; on a live screen hover and focus come from CSS. `error` marks the value invalid,
      `disabled` disables the swatch and the input. */
  state?: 'default' | 'hover' | 'focus' | 'error' | 'disabled';
  /** Whether the panel is open. Given, it is controlled; left out, the picker keeps its own state. */
  expanded?: 'false' | 'true';
  /** The first value of `expanded` when the picker keeps its own state. */
  defaultExpanded?: 'false' | 'true';
  /** Called with the new value when the panel opens or closes. */
  onExpandedChange?: (expanded: 'false' | 'true') => void;
  /** The name above the field. */
  label?: ReactNode;
  /** The line below the field; with `state="error"` it says what is wrong. */
  helperText?: ReactNode;
  /** The value: a literal (`#2F5D8A`) or a reference (`var(--color-accent)`). Given, it is controlled; left out, the
      picker keeps its own from `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Called with the new value as it is typed, drawn on the plane or picked from the project's colours. */
  onChange?: (value: string) => void;
  /** The project's colours, offered in the panel. */
  colors?: ColorOption[];
  /** The name of the list of the project's colours. */
  colorsLabel?: ReactNode;
}

const nameOf = (c: ColorOption) => (typeof c === 'string' ? c : c.name);
const shownOf = (c: ColorOption) =>
  typeof c === 'string' ? `var(${c})` : (c.value ?? `var(${c.name})`);

/** `#rgb` or `#rrggbb` as hue (0 to 360), saturation and brightness (0 to 1); null for anything else. */
function hexToHsv(text: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b),
    d = max - Math.min(r, g, b);
  const hue = !d
    ? 0
    : max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return [Math.round(hue * 60 + 360) % 360, max ? d / max : 0, max];
}

/** Hue, saturation and brightness as `#RRGGBB`. */
function hsvToHex(h: number, s: number, v: number): string {
  const k = (n: number) => (n + h / 60) % 6;
  const c = (n: number) => v - v * s * Math.max(0, Math.min(k(n), 4 - k(n), 1));
  return (
    '#' +
    [5, 3, 1]
      .map((n) =>
        Math.round(c(n) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()
  );
}

/* the plane and the strip are pictures of colour, not of the theme: their colours are set here, from the value */
const planeStyle = (hue: number): CSSProperties => ({
  background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${hue} 100% 50%)`,
});
const hueStyle: CSSProperties = {
  background: `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360].map((h) => `hsl(${h} 100% 50%)`).join(', ')})`,
};

export function ColorPicker({
  state = 'default',
  expanded,
  defaultExpanded = 'false',
  onExpandedChange,
  label,
  helperText,
  value,
  defaultValue = '',
  onChange,
  colors = [],
  colorsLabel = '프로젝트 색',
  className,
  ...rest
}: ColorPickerProps) {
  const [ownOpen, setOwnOpen] = useState(defaultExpanded);
  const [ownValue, setOwnValue] = useState(defaultValue);
  const open = expanded ?? ownOpen;
  const text = value ?? ownValue;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const off = state === 'disabled';
  const error = state === 'error';

  // what the swatch shows: a reference to a project colour shows that colour's literal
  const ref = /^var\((--[\w-]+)\)$/.exec(text.trim());
  const named = ref ? colors.find((c) => nameOf(c) === ref[1]) : undefined;
  const shown = named ? shownOf(named) : text;
  // the plane follows the shown colour while it is a hex literal, and keeps its place otherwise; the place last drawn
  // wins while it still writes the same hex (a grey keeps its hue, which hex has lost)
  const [hsv, setHsv] = useState<[number, number, number]>(() => hexToHsv(shown) ?? [0, 0, 0]);
  const fromText = hexToHsv(shown);
  const [h, s, v] = fromText && hsvToHex(...hsv) !== hsvToHex(...fromText) ? fromText : hsv;

  const write = (next: string) => {
    if (value === undefined) setOwnValue(next);
    onChange?.(next);
  };
  const draw = (nh: number, ns: number, nv: number) => {
    setHsv([nh, ns, nv]);
    write(hsvToHex(nh, ns, nv));
  };
  const setOpen = (next: 'false' | 'true', refocus = false) => {
    if (next === open) return;
    if (expanded === undefined) setOwnOpen(next);
    onExpandedChange?.(next);
    if (refocus) button.current?.focus();
  };

  // a press outside closes the panel
  useEffect(() => {
    if (open !== 'true') return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen('false');
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
    // setOpen reads the latest props on each render; the effect runs again only when the panel opens or closes
  }, [open]);

  const onPlane = (e: ReactPointerEvent<HTMLDivElement>) => {
    const plane = e.currentTarget;
    const at = (x: number, y: number) => {
      const r = plane.getBoundingClientRect();
      const clamp = (n: number) => Math.max(0, Math.min(1, n));
      draw(h, clamp((x - r.left) / r.width), 1 - clamp((y - r.top) / r.height));
    };
    plane.setPointerCapture(e.pointerId);
    at(e.clientX, e.clientY);
    const move = (ev: PointerEvent) => at(ev.clientX, ev.clientY);
    plane.addEventListener('pointermove', move);
    plane.addEventListener('pointerup', () => plane.removeEventListener('pointermove', move), {
      once: true,
    });
  };

  return (
    <div
      ref={root}
      className={cx('ui-color-picker', className)}
      {...dataProps({ state, expanded: open })}
      {...rest}
    >
      {label !== undefined && (
        <span className="ui-label" id={`${id}-label`}>
          {label}
        </span>
      )}
      <div className="ui-color-picker__box">
        <div className="ui-color-picker__field">
          <button
            ref={button}
            type="button"
            className="ui-color-picker__swatch"
            aria-haspopup="dialog"
            aria-expanded={open === 'true'}
            aria-controls={`${id}-panel`}
            aria-label="색 고르기"
            disabled={off}
            onClick={() => setOpen(open === 'true' ? 'false' : 'true')}
          >
            <ValueSwatch kind="color" size="s" value={error || !text ? 'transparent' : shown} />
          </button>
          <input
            className="ui-color-picker__value"
            type="text"
            value={text}
            aria-labelledby={label !== undefined ? `${id}-label` : undefined}
            aria-invalid={error || undefined}
            autoComplete="off"
            spellCheck={false}
            disabled={off}
            onChange={(e) => write(e.target.value)}
          />
        </div>
        <div
          id={`${id}-panel`}
          className="ui-float ui-color-picker__panel"
          role="dialog"
          aria-label="색 고르기"
          hidden={open !== 'true'}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen('false', true);
            }
          }}
        >
          <div className="ui-color-picker__plane" style={planeStyle(h)} onPointerDown={onPlane}>
            <span
              className="ui-color-picker__thumb"
              style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%` }}
            ></span>
          </div>
          <input
            className="ui-color-picker__hue"
            type="range"
            min={0}
            max={360}
            value={h}
            aria-label="색상"
            style={hueStyle}
            onChange={(e) => draw(+e.target.value, s, v)}
          />
          {colors.length > 0 && (
            <>
              <span className="ui-label" id={`${id}-colors`}>
                {colorsLabel}
              </span>
              <div
                className="ui-color-picker__values"
                role="listbox"
                aria-labelledby={`${id}-colors`}
              >
                {colors.map((c) => {
                  const reference = `var(${nameOf(c)})`;
                  return (
                    <button
                      key={nameOf(c)}
                      type="button"
                      className="ui-opt"
                      role="option"
                      aria-selected={text.trim() === reference}
                      data-value={reference}
                      onClick={() => {
                        write(reference);
                        setOpen('false', true);
                      }}
                    >
                      <ValueSwatch kind="color" size="s" value={shownOf(c)} />
                      <span>{nameOf(c)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
      {helperText !== undefined && (
        <span className="ui-help" {...(error ? { 'data-tone': 'error' } : {})}>
          {error && uiIcon('alert', 's')}
          {helperText}
        </span>
      )}
    </div>
  );
}
