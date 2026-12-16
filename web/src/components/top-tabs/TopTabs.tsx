import {
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/navigation.css';
import { cx, dataProps, uiCountWords } from '../../lib/ui/react';

/** One tab: its key, its label, and what stands after it. */
export interface TopTab {
  id: string;
  label: ReactNode;
  /** How many things are behind the tab, small and quiet after the label; read with `countLabel`'s words. */
  count?: number;
  /** The dot of something new behind the tab. The text is what a screen reader hears (새 소식 when `true`). */
  dot?: boolean | string;
  /** More attributes for the tab's button (a `data-*` mark, a handler run before the tab is picked). */
  tabProps?: ButtonHTMLAttributes<HTMLButtonElement> & Record<`data-${string}`, string | undefined>;
}

/** 탭 (Tabs): titles in a row over one panel; pressing a title changes the panel. Registry: `top-tabs` in
    src/lib/ui/topics/navigation.ts. */
export interface TopTabsProps extends HTMLAttributes<HTMLDivElement> {
  type?: 'underline' | 'boxed';
  /** `none` is the row of tabs alone, for a bar that has its own line: the content it changes is drawn elsewhere on the
      screen, so `children` is not drawn. Put `id`s of your own on the tabs (`tabProps`) to name that content by them. */
  panel?: 'shown' | 'none';
  /** Whether a tab has a count or a dot, for pictures (no rule reads it); worked out from the tabs. */
  badge?: 'false' | 'true';
  /** The words a tab's count is read with (3개); the digits alone are what is shown. */
  countLabel?: (count: number) => string;
  /** A shown state of the second tab, for pictures; on a live screen hover and focus come from CSS. */
  state?: 'default' | 'hover' | 'focus';
  /** The tabs, in order. */
  tabs: TopTab[];
  /** The current tab's id. Given, the tabs are controlled; left out, they keep their own, starting at
      `defaultSelected` or the first tab. */
  selected?: string;
  defaultSelected?: string;
  /** Called with the id of the tab pressed or reached with the arrow keys. */
  onSelectedChange?: (id: string) => void;
  /** What the row of tabs is called, for a screen reader (the tablist's aria-label). */
  listLabel?: string;
  /** The panel of the current tab. */
  children?: ReactNode;
}

export function TopTabs({
  type = 'underline',
  panel = 'shown',
  badge,
  countLabel,
  state = 'default',
  tabs,
  selected,
  defaultSelected,
  onSelectedChange,
  listLabel,
  children,
  className,
  ...rest
}: TopTabsProps) {
  const base = useId();
  const [own, setOwn] = useState(defaultSelected ?? tabs[0]?.id);
  const current = selected ?? own;
  const list = useRef<HTMLDivElement>(null);
  const at = Math.max(
    0,
    tabs.findIndex((t) => t.id === current),
  );
  const pick = (i: number, focus = false) => {
    const t = tabs[i];
    if (!t) return;
    if (selected === undefined) setOwn(t.id);
    onSelectedChange?.(t.id);
    if (focus) list.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[i]?.focus();
  };
  /* the arrow keys move to the next or previous tab and open it, round the ends */
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const k = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (!k || !tabs.length) return;
    e.preventDefault();
    pick((at + k + tabs.length) % tabs.length, true);
  };
  return (
    <div
      className={cx('ui-top-tabs', className)}
      {...dataProps({
        type,
        state,
        panel: panel === 'none' ? panel : undefined,
        badge:
          (badge ?? String(tabs.some((t) => t.count != null || t.dot))) === 'true'
            ? 'true'
            : undefined,
      })}
      {...rest}
    >
      <div
        ref={list}
        className="ui-top-tabs__list"
        role="tablist"
        aria-label={listLabel}
        onKeyDown={keys}
      >
        {tabs.map((t, i) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${base}-t${i}`}
            aria-controls={i === at && panel !== 'none' ? `${base}-p` : undefined}
            aria-selected={i === at}
            tabIndex={i === at ? 0 : -1}
            {...t.tabProps}
            onClick={(e) => {
              t.tabProps?.onClick?.(e);
              pick(i);
            }}
          >
            {t.label}
            {t.count != null && (
              <span className="ui-top-tabs__count">{uiCountWords(t.count, countLabel)}</span>
            )}
            {t.dot && (
              <span className="ui-top-tabs__dot">
                <span className="ui-vh"> {t.dot === true ? '새 소식' : t.dot}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {panel !== 'none' && (
        <div
          className="ui-top-tabs__panel"
          role="tabpanel"
          id={`${base}-p`}
          aria-labelledby={`${base}-t${at}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
