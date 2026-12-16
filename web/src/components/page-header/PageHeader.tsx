import { createElement, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/navigation.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 화면 머리 (Page header): the head of a screen or of an opened thing. The title, small marks beside it (a Tag, a
    code as `<span className="ui-mono">`), one quiet line under it, the facts at the end of the title's line
    (PageHeaderFacts) and then the actions (Buttons). Where the row is too narrow the facts and actions go under
    the title. Registry: `page-header` in src/lib/ui/topics/navigation.ts. */
export interface PageHeaderProps extends HTMLAttributes<HTMLElement> {
  /** `m`: the head of a screen, its title the screen's h1. `s`: the head of an opened thing inside a panel, its
      title an h2 at the title size. */
  size?: 'm' | 's';
  /** Whether the line under the title is drawn. Worked out from `line` when not given; a given value wins. */
  hasLine?: 'true' | 'false';
  /** `large`: the title larger (the headline size for `m`, the heading size for `s`), where it is the name of the
      place the screen stands in and has to lead it. */
  scale?: 'default' | 'large';
  /** The title's heading level, where the screen's outline asks for another than the size's own (1 for `m`, 2 for
      `s`). */
  level?: 1 | 2 | 3;
  /** Small marks beside the title: a tag, a code. */
  marks?: ReactNode;
  /** One line under the title: quiet in a screen's head, working text (a step darker) in size `s`. */
  line?: ReactNode;
  /** The facts at the end of the title's line: PageHeaderFacts. */
  facts?: ReactNode;
  /** The screen's actions, last. */
  actions?: ReactNode;
  /** The title. */
  children?: ReactNode;
}

export function PageHeader({
  size = 'm',
  hasLine,
  scale = 'default',
  level,
  marks,
  line,
  facts,
  actions,
  children,
  className,
  ...rest
}: PageHeaderProps) {
  const lined = hasLine ?? (line != null ? 'true' : 'false');
  return (
    <header
      className={cx('ui-page-header', className)}
      {...dataProps({ size, 'has-line': lined, scale })}
      {...rest}
    >
      <div className="ui-page-header__main">
        <div className="ui-page-header__heading">
          {createElement(
            `h${level ?? (size === 's' ? 2 : 1)}`,
            { className: 'ui-page-header__title' },
            children,
          )}
          {marks != null && <span className="ui-page-header__marks">{marks}</span>}
        </div>
        {lined === 'true' && line != null && <p className="ui-page-header__line">{line}</p>}
      </div>
      {facts != null && <dl className="ui-page-header__facts">{facts}</dl>}
      {actions != null && <div className="ui-page-header__actions">{actions}</div>}
    </header>
  );
}

/** One fact of a PageHeader: a quiet name and its value (a Person, a date). */
export interface PageHeaderFactProps extends HTMLAttributes<HTMLDivElement> {
  /** The fact's name (담당, 마감). */
  label?: ReactNode;
  /** The value is a number or a date: its digits take one width. */
  tabular?: boolean;
  /** The value. */
  children?: ReactNode;
}

export function PageHeaderFact({
  label,
  tabular = false,
  children,
  className,
  ...rest
}: PageHeaderFactProps) {
  return (
    <div className={cx('ui-page-header__fact', className)} {...rest}>
      <dt>{label}</dt>
      <dd className={tabular ? 'ui-tabular' : undefined}>{children}</dd>
    </div>
  );
}
