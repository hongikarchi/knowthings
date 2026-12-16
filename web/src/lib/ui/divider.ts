/* divider.ts: the bar between two panes ([role=separator], `.ui-split-view__divider`), in one place for the registry
   (UI.divider), the catalogue's side columns and the React SplitView. The pointer drags it from where it was taken;
   the arrow keys, Home and End move it. */
export interface DividerOptions {
  /** Where it stands now, in its own unit. */
  now(): number;
  /** Moves it; the caller keeps it inside its limits and writes aria-valuenow. */
  set(value: number): void;
  /** How far one pixel to the right moves it: negative for a pane at the right. */
  perPixel(): number;
  /** One press of the right arrow. */
  step: number;
  home(): void;
  end(): void;
  /** The move is over: the button is up, or a key was pressed. */
  done?(): void;
}

/** Wires a divider; what it returns takes the listeners off again. */
export function wireDivider(d: HTMLElement, opt: DividerOptions): () => void {
  let letGo: (() => void) | undefined;
  const down = (e: PointerEvent) => {
    if (e.button) return;
    const x = e.clientX,
      from = opt.now();
    e.preventDefault(); /* no text is selected under the drag */
    d.dataset.held = 'true'; /* no focus ring while the pointer has it */
    d.focus({ preventScroll: true });
    d.setPointerCapture(e.pointerId);
    d.dataset.drag = 'true';
    const move = (ev: PointerEvent) => opt.set(from + (ev.clientX - x) * opt.perPixel());
    const up = () => {
      letGo?.();
      opt.done?.();
    };
    letGo = () => {
      delete d.dataset.drag;
      d.removeEventListener('pointermove', move);
      d.removeEventListener('pointerup', up);
      d.removeEventListener('lostpointercapture', up);
      letGo = undefined;
    };
    d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up);
    d.addEventListener('lostpointercapture', up);
  };
  const key = (e: KeyboardEvent) => {
    delete d.dataset.held;
    const k = ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key];
    if (k) opt.set(opt.now() + k * opt.step);
    else if (e.key === 'Home') opt.home();
    else if (e.key === 'End') opt.end();
    else return;
    e.preventDefault();
    opt.done?.();
  };
  d.addEventListener('pointerdown', down);
  d.addEventListener('keydown', key);
  return () => {
    letGo?.();
    d.removeEventListener('pointerdown', down);
    d.removeEventListener('keydown', key);
  };
}
