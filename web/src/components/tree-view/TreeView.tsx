import {
  type ButtonHTMLAttributes,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/list-views.css';
import { uiCountWords, cx, dataProps, uiIcon } from '../../lib/ui/react';
import { treeMove } from '../../lib/ui/tree-keys';

/** One row of a tree: a leaf, or a branch when it has children. */
export interface TreeNode {
  /** Kept across renders to remember which branches are open and which row is the Tab stop; the label when left
      out, or the row's place when the label is not text. Give one when labels repeat among siblings. */
  id?: string;
  label: ReactNode;
  /** The small mono number at the end of a branch's row; by default the number of its children. A number is shown
      as digits and read with the tree's `countLabel` words; anything else is shown and read as given. */
  count?: ReactNode;
  children?: TreeNode[];
  /** The current row (the current place): written as aria-current="true". The tree navigates rather than selects,
      so there is no aria-selected. A shown current row is where Tab first enters the tree. */
  selected?: boolean;
  /** Whether a branch starts open; the tree's `expanded` when left out. */
  expanded?: boolean;
  /** The icon the row leads with; a folder for a branch and a file for a leaf when left out. */
  icon?: ReactNode;
  /** More attributes for the row's button (data-*, aria-*), such as where a press leads. */
  rowProps?: ButtonHTMLAttributes<HTMLButtonElement> & Record<`data-${string}`, string | undefined>;
}

/** 트리 뷰 (Tree view): rows that open the rows under them, indented one step per level. Registry: `tree-view` in
    src/lib/ui/topics/list-views.ts. A tree needs a name: give `aria-label` or `aria-labelledby`. */
export interface TreeViewProps extends Omit<HTMLAttributes<HTMLUListElement>, 'children'> {
  /** Whether a branch starts open when its node does not say. Opening and closing is the tree's own state. */
  expanded?: 'true' | 'false';
  /** A shown state, for pictures, drawn on the selected row (or the first leaf); on a live screen hover comes from CSS
      and selection from the nodes' `selected`. */
  state?: 'default' | 'hover' | 'selected';
  /** The rows, nested. */
  items: TreeNode[];
  /** Called when a row is pressed, with its node and the nodes above it; a branch also opens or closes. */
  onRowPress?: (node: TreeNode, path: TreeNode[]) => void;
  /** The words a branch's count is read with (3개, 3장); the digits alone are what is shown. A string, as it is
      hidden text. */
  countLabel?: (count: number) => string;
}

const keyOf = (n: TreeNode, at: string, i: number) =>
  `${at}/${n.id ?? (typeof n.label === 'string' || typeof n.label === 'number' ? n.label : `#${i}`)}`;

/** Whether a node's branch is open: the tree's own state, else the node's, else the tree's `expanded`. */
const openOf = (
  n: TreeNode,
  key: string,
  open: Record<string, boolean>,
  expanded: TreeViewProps['expanded'],
) => open[key] ?? n.expanded ?? expanded === 'true';

/** The key of the row that is the tree's one Tab stop: the row last reached while it is still shown, else the shown
    current row, else the first row. Rows under a closed branch are not shown.
    @internal exported for tests */
export function tabStop(
  items: TreeNode[],
  open: Record<string, boolean>,
  expanded: TreeViewProps['expanded'],
  last?: string,
): string | undefined {
  const shown: [string, TreeNode][] = [];
  const walk = (list: TreeNode[], at: string) =>
    list.forEach((n, i) => {
      const key = keyOf(n, at, i);
      shown.push([key, n]);
      if (n.children?.length && openOf(n, key, open, expanded)) walk(n.children, key);
    });
  walk(items, '');
  if (last && shown.some(([k]) => k === last)) return last;
  return (shown.find(([, n]) => n.selected) ?? shown[0])?.[0];
}

/** The row a shown state is drawn on: the selected one, else the first leaf. */
function stateRow(items: TreeNode[]): TreeNode | undefined {
  const all: TreeNode[] = [];
  const walk = (list: TreeNode[]) =>
    list.forEach((n) => {
      all.push(n);
      if (n.children) walk(n.children);
    });
  walk(items);
  return all.find((n) => n.selected) ?? all.find((n) => !n.children?.length);
}

export function TreeView({
  expanded = 'true',
  state = 'default',
  items,
  onRowPress,
  countLabel,
  className,
  onKeyDown,
  ...rest
}: TreeViewProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // the row last reached; the Tab stop is worked out from it on each render (tabStop)
  const [last, setLast] = useState<string>();
  // each branch row's open-or-close, for the arrow keys: they open and close without a press (no onRowPress)
  const toggles = useRef(new Map<Element, () => void>());
  const marked = state !== 'default' ? stateRow(items) : undefined;
  const stop = tabStop(items, open, expanded, last);

  const rows = (list: TreeNode[], depth: number, at: string, path: TreeNode[]): ReactNode =>
    list.map((n, i) => {
      const key = keyOf(n, at, i);
      const branch = !!n.children?.length;
      const isOpen = openOf(n, key, open, expanded);
      const toggle = () => {
        setOpen((o) => ({ ...o, [key]: !isOpen }));
        // closing a branch can hide the row last reached; the branch takes the Tab stop
        if (isOpen) setLast(key);
      };
      return (
        <li key={key} role="none">
          <button
            {...n.rowProps}
            type="button"
            className={cx('ui-tree-view__row', n.rowProps?.className)}
            role="treeitem"
            aria-level={depth + 1}
            aria-setsize={list.length}
            aria-posinset={i + 1}
            tabIndex={key === stop ? 0 : -1}
            style={{ ...n.rowProps?.style, '--_depth': depth } as CSSProperties}
            {...(branch ? { 'aria-expanded': isOpen } : { 'data-leaf': '' })}
            {...(n.selected ? { 'aria-current': 'true' as const } : {})}
            {...(n === marked ? { 'data-state': state } : {})}
            ref={(el) => {
              if (!el || !branch) return;
              toggles.current.set(el, toggle);
              return () => void toggles.current.delete(el);
            }}
            onFocus={(e) => {
              n.rowProps?.onFocus?.(e);
              setLast(key);
            }}
            onClick={(e) => {
              n.rowProps?.onClick?.(e);
              setLast(key);
              if (branch) toggle();
              onRowPress?.(n, path);
            }}
          >
            <span className="ui-tree-view__chev">{branch && uiIcon('chevron-right')}</span>
            {n.icon ?? uiIcon(branch ? 'folder' : 'file')}
            <span className="ui-tree-view__name">{n.label}</span>
            {branch && (
              <span className="ui-tree-view__count">
                {uiCountWords(n.count ?? n.children!.length, countLabel)}
              </span>
            )}
          </button>
          {branch && (
            <ul role="group" hidden={!isOpen}>
              {rows(n.children!, depth + 1, key, [...path, n])}
            </ul>
          )}
        </li>
      );
    });

  /* the keys of a tree (tree-keys.ts): down and up, home and end, right opens or goes in, left closes or goes up, a
     letter goes to the next row whose name starts with it */
  const keys = (e: KeyboardEvent<HTMLUListElement>) => {
    onKeyDown?.(e);
    const r = (e.target as HTMLElement).closest<HTMLButtonElement>('.ui-tree-view__row');
    if (!r || e.defaultPrevented) return;
    const shown = [
      ...e.currentTarget.querySelectorAll<HTMLButtonElement>('.ui-tree-view__row'),
    ].filter((x) => !x.closest('[hidden]'));
    const move = treeMove(
      e,
      r,
      shown,
      (x) => x.querySelector('.ui-tree-view__name')?.textContent ?? '',
    );
    if (!move) return;
    e.preventDefault();
    if (move.toggle) toggles.current.get(r)?.();
    else move.to?.focus();
  };

  return (
    <ul
      className={cx('ui-tree-view', className)}
      role="tree"
      {...dataProps({ expanded, state })}
      onKeyDown={keys}
      {...rest}
    >
      {rows(items, 0, '', [])}
    </ul>
  );
}
