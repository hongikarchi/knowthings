import {
  createContext,
  useContext,
  useId,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/navigation.css';
import { cx, dataProps, uiCountWords } from '../../lib/ui/react';

/** 옆 메뉴 (Side navigation): the labelled side column of an application. A head (the product's mark, name and a line
    under it), then SideNavGroups of SideNavItems, and a foot (the person, a Person with `layout="stack"`). The head
    and the foot stay; the groups scroll. Registry: `side-nav` in src/lib/ui/topics/navigation.ts.
    It is not a `<nav>` itself: in an AppFrame's `side` it stands in the frame's nav; anywhere else put it in one. */
export interface SideNavProps extends HTMLAttributes<HTMLDivElement> {
  /** Where a row's `meta` stands: `one` after the title on the same line, `two` under it. */
  lines?: 'one' | 'two';
  /** A shown state, for pictures; a row takes its own `state`. */
  state?: 'default' | 'hover' | 'pressed' | 'focus' | 'disabled';
  /** The product's mark: an icon, drawn on the action ground. */
  mark?: ReactNode;
  /** The product's name. */
  name?: ReactNode;
  /** One quiet line under the name (the office). */
  note?: ReactNode;
  /** The way back, over the groups and staying while they scroll: a BackNavigation of type `arrow-label`. */
  back?: ReactNode;
  /** What stays at the foot: the person. */
  foot?: ReactNode;
  /** The groups: SideNavGroups. */
  children?: ReactNode;
}

export function SideNav({
  lines = 'one',
  state = 'default',
  mark,
  name,
  note,
  back,
  foot,
  children,
  className,
  ...rest
}: SideNavProps) {
  return (
    <div className={cx('ui-side-nav', className)} {...dataProps({ lines, state })} {...rest}>
      {(mark != null || name != null || note != null) && (
        <div className="ui-side-nav__head">
          {mark != null && <span className="ui-side-nav__mark">{mark}</span>}
          <span className="ui-side-nav__names">
            {name != null && <b className="ui-side-nav__name">{name}</b>}
            {note != null && <span className="ui-side-nav__note">{note}</span>}
          </span>
        </div>
      )}
      {back != null && <div className="ui-side-nav__back">{back}</div>}
      <div className="ui-side-nav__body">{children}</div>
      {foot != null && <div className="ui-side-nav__foot">{foot}</div>}
    </div>
  );
}

/** Whether the rows of the group are things to open (a button each, the current one `aria-current="true"`) or places
    to go (a link each, the current one `aria-current="page"`). */
const Kind = createContext<'page' | 'true'>('page');

/** One group of rows. With a `label` it is named by it; without one, name it with `aria-label` (주 메뉴). */
export interface SideNavGroupProps extends Omit<HTMLAttributes<HTMLDivElement>, 'role'> {
  /** The group's label, small and quiet over its rows. */
  label?: ReactNode;
  /** One action at the end of the label's line: a ghost Button of size `s` with an icon only, or a short note. */
  action?: ReactNode;
  /** A field over the rows that says which things they are: a Select with an `aria-label`. */
  field?: ReactNode;
  /** The rows: SideNavItems. */
  children?: ReactNode;
}

export function SideNavGroup({
  label,
  action,
  field,
  children,
  className,
  ...rest
}: SideNavGroupProps) {
  const id = useId();
  const named = label != null;
  return (
    <div
      className={cx('ui-side-nav__group', className)}
      role="group"
      aria-labelledby={named ? id : undefined}
      {...rest}
    >
      {(named || action != null) && (
        <div className="ui-side-nav__label">
          <span id={id}>{label}</span>
          {action != null && <span className="ui-side-nav__action">{action}</span>}
        </div>
      )}
      {field != null && <div className="ui-side-nav__field">{field}</div>}
      <ul className="ui-side-nav__list">
        <Kind.Provider value={named ? 'true' : 'page'}>{children}</Kind.Provider>
      </ul>
    </div>
  );
}

/** One row: a place to go (with `href`, a link) or a thing to open (a button). */
export interface SideNavItemProps extends HTMLAttributes<HTMLElement> {
  /** Where the row goes; with it the row is a link, without it a button. */
  href?: string;
  target?: string;
  rel?: string;
  /** The row's icon, before its title. */
  icon?: ReactNode;
  /** A quiet line of the row (a code, a phase): after the title or under it, as the SideNav's `lines` says. A code
      in it is given as `<span className="ui-mono">`. */
  meta?: ReactNode;
  /** What ends the row: a number is a count, shown as digits and read with `countLabel`; anything else (a tick with
      its hidden word) is drawn as given. */
  count?: ReactNode;
  /** The words of a count for a screen reader; by default `${n}개`. */
  countLabel?: (n: number) => string;
  /** The current row: `aria-current="page"` on a place of an unlabelled group, `"true"` on a thing of a labelled
      one. Give `aria-current` yourself to say otherwise. */
  current?: boolean;
  /** The row cannot be used now. Written as aria-disabled="true", so it stays focusable; a press does nothing. */
  disabled?: boolean;
  /** A shown state, for pictures. */
  state?: 'default' | 'hover' | 'pressed' | 'focus' | 'disabled';
  /** The title. */
  children?: ReactNode;
}

/** A press on a row that cannot be used: nothing happens, and it goes no further. */
const stop = (e: MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

export function SideNavItem(props: SideNavItemProps) {
  return sideNavRow(props, useContext(Kind));
}

/** @internal A row drawn for its group's kind, apart from SideNavItem so a test can press it without a DOM. */
export function sideNavRow(
  {
    href,
    target,
    rel,
    icon,
    meta,
    count,
    countLabel,
    current = false,
    disabled = false,
    state = 'default',
    children,
    className,
    onClick,
    ...rest
  }: SideNavItemProps,
  kind: 'page' | 'true',
) {
  const off = disabled || state === 'disabled';
  const title = <span className="ui-side-nav__title">{children}</span>;
  const shared = {
    ...rest,
    className: cx('ui-side-nav__item', className),
    ...(current ? { 'aria-current': rest['aria-current'] ?? kind } : {}),
    ...(state !== 'default' ? { 'data-state': state } : {}),
    ...(off ? { 'aria-disabled': true } : {}),
    onClick: off ? stop : onClick,
  };
  const inner = (
    <>
      {icon}
      {meta != null ? (
        <span className="ui-side-nav__text">
          {title}
          <span className="ui-side-nav__meta">{meta}</span>
        </span>
      ) : (
        title
      )}
      {count != null && count !== false && (
        <span className="ui-side-nav__count">{uiCountWords(count, countLabel)}</span>
      )}
    </>
  );
  return (
    <li>
      {href !== undefined ? (
        <a href={href} target={target} rel={rel} {...shared}>
          {inner}
        </a>
      ) : (
        <button type="button" {...shared}>
          {inner}
        </button>
      )}
    </li>
  );
}
