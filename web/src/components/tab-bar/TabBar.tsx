import { useState, type HTMLAttributes, type MouseEvent } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/feedback.css';
import '../../lib/ui/topics/navigation.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** One place of the bar: its key, its name, its line icon (a name of src/lib/ui/icons.ts) and, with the bar's
    `badge` on, its mark: `true` draws the dot that says something new is there, a number above 0 draws a count of
    what waits there (99+ past 99). The other props go to the place's own element: with `href` it is a link (`<a>`,
    which also takes `target` and `rel`), otherwise a button; `onClick`, `aria-*`, `data-*` and the rest are written
    on it. An `aria-label` of the caller's names the place in place of its label, with its count. */
export interface TabBarItem extends Omit<HTMLAttributes<HTMLElement>, 'id' | 'children'> {
  id: string;
  label: string;
  icon: string;
  badge?: boolean | number;
  /** Where the place leads: the item is drawn as a link. */
  href?: string;
  target?: string;
  rel?: string;
  [data: `data-${string}`]: string | number | boolean | undefined;
}

/** 탭 바 (Tab bar): the three or four big places of an app, always in sight; a row at the bottom of a phone or a
    rail at the left of a window. Registry: `tab-bar` in src/lib/ui/topics/navigation.ts. Without words (`labels`
    `false`, and on the left rail unless `labels` is `true`) each place is named by its `aria-label` (with its count) and `title`;
    on a rail with words the `title` stays, the whole of a name the rail cuts. */
export interface TabBarProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** Words with the icons: `auto` where there is room (under the icons of the bottom row, none on the rail), `true`
      also on the rail (a short name under each icon, for people new to it on a desktop), `false` none. */
  labels?: 'auto' | 'true' | 'false';
  /** `true` draws each place's mark: the dot on the places marked `badge: true`, the count on those given a number. */
  badge?: 'false' | 'true';
  side?: 'bottom' | 'left';
  /** The places, in order. */
  items: TabBarItem[];
  /** The current place's id. Given, the bar is controlled; left out, it keeps its own, starting at
      `defaultSelected` or the first place. */
  selected?: string;
  defaultSelected?: string;
  /** Called with the id of the place pressed, after the place's own `onClick`; the place becomes current even when
      that `onClick` prevents the default (a router's link), and also on a press that opens the link elsewhere. */
  onSelectedChange?: (id: string) => void;
  /** What the bar is called, for a screen reader. */
  'aria-label'?: string;
}

export function TabBar({
  labels = 'auto',
  badge = 'false',
  side = 'bottom',
  items,
  selected,
  defaultSelected,
  onSelectedChange,
  className,
  'aria-label': name = '주 메뉴',
  ...rest
}: TabBarProps) {
  const [own, setOwn] = useState(defaultSelected ?? items[0]?.id);
  const current = selected ?? own;
  /* words where there is room: under the icons of the bottom row; on the rail only when asked, short */
  const bare = labels === 'false' || (side === 'left' && labels !== 'true');
  return (
    <nav
      className={cx('ui-tab-bar', className)}
      {...dataProps({ labels, badge, side })}
      aria-label={name}
      {...rest}
    >
      {items.map(
        ({
          id,
          label,
          icon,
          badge: mark,
          href,
          target,
          rel,
          className: itemClass,
          onClick,
          'aria-label': callerName,
          title,
          ...props
        }) => {
          const on = badge === 'true' ? mark : undefined;
          const count = typeof on === 'number' && on > 0 ? (on > 99 ? '99+' : String(on)) : '';
          /* the caller's props first, so the bar's own values (class, current place, name) are never undone by them.
             Without words, or with a name of the caller's, the count is said in the place's name. */
          const named = bare || callerName !== undefined;
          const shared = {
            ...props,
            className: cx('ui-tab-bar__item', itemClass),
            'aria-current': id === current ? ('page' as const) : undefined,
            'aria-label': named
              ? count
                ? `${callerName ?? label} ${count}`
                : (callerName ?? label)
              : undefined,
            /* on the rail the whole name is also the hover tip: the only one without words, the whole of a cut one */
            title: title ?? (bare || side === 'left' ? label : undefined),
            onClick: (e: MouseEvent<HTMLElement>) => {
              onClick?.(e);
              if (selected === undefined) setOwn(id);
              onSelectedChange?.(id);
            },
          };
          const inside = (
            <>
              {uiIcon(icon)}
              {!bare && <span>{label}</span>}
              {/* after the words, so a reader hears the name first; CSS places it over the icon */}
              {on === true && <span className="ui-badge ui-tab-bar__badge" data-type="dot"></span>}
              {count && (
                <span className="ui-badge ui-tab-bar__badge" data-type="count">
                  {count}
                </span>
              )}
            </>
          );
          return href !== undefined ? (
            <a key={id} href={href} target={target} rel={rel} {...shared}>
              {inside}
            </a>
          ) : (
            <button key={id} type="button" {...shared}>
              {inside}
            </button>
          );
        },
      )}
    </nav>
  );
}
