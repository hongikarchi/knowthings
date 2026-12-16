import {
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/button-states.css';
import '../../lib/ui/topics/content.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 사진 크게 보기 (Photo viewer): one photo opened large over the page, with its name, what can be done with it,
    its caption, and who put it up when. Registry: `photo-viewer` in src/lib/ui/topics/content.ts.
    Open is the caller's state: `open` shows it; `onClose` is called by the close button, the scrim and Escape. As the
    `Modal` component, it is drawn in place over its own scrim; focus goes to the close button and stays inside (Tab
    wraps), and goes back where it was on close. The fit button "실제 크기" is a toggle (aria-pressed): pressed, the
    photo is shown at its actual size and its ground scrolls; each opening starts again from `fit`. */
export interface PhotoViewerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** The fit it opens with: `contain` fits the photo to the window, `actual` shows it at its own size. */
  fit?: 'contain' | 'actual';
  open?: boolean;
  onClose?: () => void;
  /** Called when the fit button switches the fit. */
  onFitChange?: (fit: 'contain' | 'actual') => void;
  /** The photo: an `<img>` with its alt text. */
  children?: ReactNode;
  /** The photo's name, in the head; it names the dialog. */
  title: string;
  /** What can be done besides fitting and closing, as ghost `Button`s (download, delete), in the head. */
  actions?: ReactNode;
  /** What the person who put it up wrote about it. */
  caption?: ReactNode;
  /** Who put it up; the avatar shows its first letter. */
  uploader?: string;
  /** When, usually a `<time dateTime>`. */
  time?: ReactNode;
}

export function PhotoViewer({
  fit = 'contain',
  open = false,
  onClose,
  onFitChange,
  children,
  title,
  actions,
  caption,
  uploader,
  time,
  className,
  onKeyDown,
  ...rest
}: PhotoViewerProps) {
  const box = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLSpanElement>(null);
  const titleId = useId();
  const [shown, setShown] = useState(fit);
  /* each opening starts again from the given fit */
  useEffect(() => {
    if (open) setShown(fit);
  }, [open, fit]);
  useEffect(() => {
    if (!open || !box.current) return;
    const back = document.activeElement as HTMLElement | null;
    /* the close button is the last of the head's buttons */
    ((tools.current?.lastElementChild as HTMLElement | null) ?? box.current).focus();
    return () => back?.focus?.();
  }, [open]);
  if (!open) return null;
  const actual = shown === 'actual';
  const toggle = () => {
    const next = actual ? 'contain' : 'actual';
    setShown(next);
    onFitChange?.(next);
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose?.();
    } else if (e.key === 'Tab') {
      const list = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const at = list.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && at <= 0) {
        e.preventDefault();
        list[list.length - 1]?.focus();
      } else if (!e.shiftKey && at === list.length - 1) {
        e.preventDefault();
        list[0]?.focus();
      }
    }
  };
  return (
    <>
      <div
        ref={box}
        className={cx('ui-photo-viewer ui-layer', className)}
        {...dataProps({ fit: shown })}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={keys}
        {...rest}
      >
        <header className="ui-photo-viewer__head">
          <h2 className="ui-photo-viewer__title" id={titleId}>
            {title}
          </h2>
          <span className="ui-photo-viewer__actions" ref={tools}>
            <Button
              variant="ghost"
              size="s"
              icon="start"
              iconContent={uiIcon('maximize')}
              className="ui-state-selected"
              aria-pressed={actual}
              onClick={toggle}
            >
              실제 크기
            </Button>
            {actions}
            <Button
              variant="ghost"
              size="s"
              icon="only"
              iconContent={uiIcon('close')}
              aria-label="닫기"
              onClick={onClose}
            />
          </span>
        </header>
        <div
          className="ui-photo-viewer__stage"
          role="region"
          /* only a scrolling stage needs the keyboard (arrow keys scroll it) */
          tabIndex={actual ? 0 : undefined}
          aria-label={`사진, ${actual ? '실제 크기' : '창에 맞춤'}`}
        >
          {children}
        </div>
        {(caption != null || uploader != null || time != null) && (
          <footer className="ui-photo-viewer__foot">
            {caption != null && <p className="ui-photo-viewer__caption">{caption}</p>}
            {(uploader != null || time != null) && (
              <span className="ui-photo-viewer__by">
                {uploader != null && (
                  <>
                    <span className="ui-avatar" data-size="s" aria-hidden="true">
                      {uploader.slice(0, 1)}
                    </span>
                    <b>{uploader}</b>
                  </>
                )}
                {time}
              </span>
            )}
          </footer>
        )}
      </div>
      <div className="ui-photo-viewer__scrim" aria-hidden="true" onClick={onClose} />
    </>
  );
}
