import { createElement, useId, type FormEvent, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/form.css';
import '../../lib/ui/topics/navigation.css';
import { cx, dataProps, uiCountWords, uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';

/** 자세히 칸 (Detail panel): the opened thing as a column. The head says where it is and closes it; the body scrolls
    and stacks what is put in it (a PageHeader of size `s`, a StatRow, DetailPanelSections); the foot stays: a
    writing line, then the thing's actions, the primary one last. With `writeLine="end"` the writing line ends the body
    instead, after the last section.
    In an AppFrame's `asideContent` it is the whole column at its own width. In the frame's screen (the phone form)
    it is the whole screen: a pinned foot stays at the screen's bottom over the tab bar while the body scrolls, its
    actions a finger high; without a foot the screen scrolls. Leave `where` and `onClose` out there when the top
    bar already holds a BackNavigation.
    Registry: `detail-panel` in src/lib/ui/topics/navigation.ts. Name it with `aria-label` (the thing's name). */
export interface DetailPanelProps extends HTMLAttributes<HTMLElement> {
  /** Whether a foot stays under the body. Worked out from what is given for it (`actions`, `more`, and
      `write` unless `writeLine` is `end`) when not given; a given value wins. */
  foot?: 'none' | 'pinned';
  /** `hair` parts the body's parts with hairlines as well as room. */
  rules?: 'none' | 'hair';
  /** Where the thing is, in the head: a quiet path and, last, the thing's own code as `<b className="ui-mono">`. */
  where?: ReactNode;
  /** Called when the close button is pressed. Without it (and without `where`) no head is drawn. */
  onClose?: () => void;
  /** What a screen reader calls the close button; by default '닫기'. */
  closeLabel?: string;
  /** Where the writing line stands: in the foot (the default), or at the end of the body, after the last section,
      so a reply is written under the talk it answers. The catalogue's key is `write-line`, not `write`:
      `data-write` is the program's hook for the button that writes a change, which a part must not take. */
  writeLine?: 'foot' | 'end';
  /** The writing line: a field (an `<input className="ui-input">`) and its send Button of type `submit`. */
  write?: ReactNode;
  /** Called when the writing line is sent; the page does not reload. */
  onWrite?: (e: FormEvent<HTMLFormElement>) => void;
  /** The thing's actions at the end of the foot: Buttons of size `s`, the primary one last. */
  actions?: ReactNode;
  /** What else the thing can do, quiet at the start of the actions' line: a ghost Button of size `s`. */
  more?: ReactNode;
  /** The body. */
  children?: ReactNode;
}

export function DetailPanel({
  foot,
  rules = 'none',
  where,
  onClose,
  closeLabel = '닫기',
  writeLine = 'foot',
  write,
  onWrite,
  actions,
  more,
  children,
  className,
  ...rest
}: DetailPanelProps) {
  const line = write != null && (
    <form
      className="ui-detail-panel__write"
      onSubmit={(e) => {
        e.preventDefault();
        onWrite?.(e);
      }}
    >
      {write}
    </form>
  );
  const inFoot = writeLine === 'foot' && line;
  const filled = !!inFoot || actions != null || more != null;
  const footed = foot ?? (filled ? 'pinned' : 'none');
  return (
    <section
      className={cx('ui-detail-panel', className)}
      {...dataProps({ foot: footed, rules, 'write-line': writeLine })}
      {...rest}
    >
      {(where != null || onClose) && (
        <header className="ui-detail-panel__head">
          <span className="ui-detail-panel__where">{where}</span>
          {onClose && (
            <Button
              variant="ghost"
              size="s"
              icon="only"
              iconContent={uiIcon('close')}
              aria-label={closeLabel}
              onClick={onClose}
            />
          )}
        </header>
      )}
      <div className="ui-detail-panel__body">
        {children}
        {writeLine === 'end' && line}
      </div>
      {footed === 'pinned' && filled && (
        <footer className="ui-detail-panel__foot">
          {inFoot}
          {(actions != null || more != null) && (
            <div className="ui-detail-panel__actions">
              {more != null && <span className="ui-detail-panel__more">{more}</span>}
              {actions}
            </div>
          )}
        </footer>
      )}
    </section>
  );
}

/** One section of a DetailPanel's body: a heading, an optional count beside it and a small note at the end of that
    line, then the section's content. */
export interface DetailPanelSectionProps extends HTMLAttributes<HTMLElement> {
  /** The heading. */
  heading?: ReactNode;
  /** The heading's level; 3 by default, under the panel's own title. */
  level?: 2 | 3 | 4;
  /** How many things the section holds: a number is shown as digits and read with `countLabel`. */
  count?: ReactNode;
  /** The words of the count for a screen reader; by default `${n}개`. */
  countLabel?: (n: number) => string;
  /** A small quiet note at the end of the heading's line (3 / 4). */
  note?: ReactNode;
  /** The section's content. */
  children?: ReactNode;
}

export function DetailPanelSection({
  heading,
  level = 3,
  count,
  countLabel,
  note,
  children,
  className,
  ...rest
}: DetailPanelSectionProps) {
  const id = useId();
  return (
    <section
      className={cx('ui-detail-panel__section', className)}
      aria-labelledby={heading != null ? id : undefined}
      {...rest}
    >
      {heading != null && (
        <div className="ui-detail-panel__section-head">
          {createElement(`h${level}`, { id }, heading)}
          {count != null && count !== false && (
            <span className="ui-detail-panel__count">{uiCountWords(count, countLabel)}</span>
          )}
          {note != null && <span className="ui-detail-panel__note">{note}</span>}
        </div>
      )}
      {children}
    </section>
  );
}
