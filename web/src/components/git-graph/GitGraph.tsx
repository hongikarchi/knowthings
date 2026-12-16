import { useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/code.css';
import { cx, dataProps } from '../../lib/ui/react';
import {
  cat,
  layout,
  rowMarks,
  spoken,
  type Commit,
  type CommitWords,
} from '../../lib/ui/git-lanes';
import { Tag } from '../tag/Tag';

export type { Commit };

/** 깃 그래프 (Git graph): a repository's history, newest first, one row per commit with its slice of the graph; a
    branch leaves and joins through rounded bends, the checked-out commit is ringed, a row is chosen by press or keys.
    Registry: `git-graph` in src/lib/ui/topics/code.ts; the lanes are src/lib/ui/git-lanes.ts. */
export interface GitGraphProps extends Omit<
  HTMLAttributes<HTMLOListElement>,
  'children' | 'onSelect'
> {
  /** A shown state, for pictures, drawn on the second row; on a live screen hover and focus come from CSS and the
      selection from `selected`. */
  state?: 'default' | 'hover' | 'focus' | 'selected';
  /** The commits in topological order (`git log --topo-order`): every child above its parents. A parent not in the
      list runs its line to the bottom edge. */
  commits: Commit[];
  /** The chosen commit's id. Given, the list follows it (with `onSelect`); left out, the list keeps its own choice. */
  selected?: string | null;
  /** Called with a commit's id when its row is pressed, or chosen with Enter or Space. */
  onSelect?: (id: string) => void;
  /** The list's name for a screen reader. */
  label?: string;
  /** The words a row is read with (`{ commit: '파일 수정', branch: '갈래', head: '지금 것' }`), for a screen that does
      not speak of commits and branches; those left out keep theirs. */
  words?: Partial<CommitWords>;
}

export function GitGraph({
  state = 'default',
  commits,
  selected,
  onSelect,
  label = '커밋 기록',
  words,
  className,
  style,
  onKeyDown,
  ...rest
}: GitGraphProps) {
  const [own, setOwn] = useState<string | null>(null);
  const chosen = selected !== undefined ? selected : own;
  /* the tab stop follows a commit, not a row number, so it survives a history that grows or shrinks: the commit last
     moved to, else the chosen one, else the first */
  const [focusId, setFocusId] = useState<string | null>(null);
  const at = (id: string | null) => (id == null ? -1 : commits.findIndex((c) => c.id === id));
  const tabAt = Math.max(0, at(focusId) >= 0 ? at(focusId) : at(chosen));
  const m = layout(commits);
  const forced = state !== 'default' ? 1 : -1;

  const choose = (id: string) => {
    setOwn(id);
    setFocusId(id);
    onSelect?.(id);
  };

  /* arrow keys, Home, End and the page keys move along the rows; the row moved to takes the tab stop */
  const keys = (e: KeyboardEvent<HTMLOListElement>) => {
    onKeyDown?.(e);
    const r = (e.target as HTMLElement).closest<HTMLButtonElement>('.ui-git-graph__row');
    if (!r || e.defaultPrevented) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.ui-git-graph__row')];
    const i = rows.indexOf(r),
      page = Math.max(1, Math.floor(e.currentTarget.clientHeight / (r.offsetHeight || 1)) - 1);
    const to = (
      {
        ArrowDown: i + 1,
        ArrowUp: i - 1,
        Home: 0,
        End: rows.length - 1,
        PageDown: i + page,
        PageUp: i - page,
      } as Record<string, number>
    )[e.key];
    if (to == null) return;
    e.preventDefault();
    const j = Math.max(0, Math.min(rows.length - 1, to));
    setFocusId(rows[j]!.dataset.commit ?? null);
    rows[j]!.focus();
  };

  return (
    <ol
      className={cx('ui-git-graph', className)}
      {...dataProps({ state })}
      style={{ '--_lanes': m.lanes, ...style } as CSSProperties}
      aria-label={label}
      onKeyDown={keys}
      {...rest}
    >
      {commits.map((c, r) => {
        const mk = rowMarks(m, commits, r),
          k = cat(m.col[r]!);
        return (
          <li key={c.id}>
            <button
              type="button"
              className="ui-git-graph__row"
              data-commit={c.id}
              {...(r === forced ? { 'data-state': state } : {})}
              {...(c.id === chosen ? { 'aria-current': 'true' as const } : {})}
              tabIndex={r === tabAt ? 0 : -1}
              aria-label={spoken(c, words)}
              onClick={() => choose(c.id)}
            >
              <svg
                className="ui-git-graph__graph"
                viewBox={mk.viewBox}
                aria-hidden="true"
                focusable="false"
              >
                {mk.lines.map((l, i) => (
                  <path key={i} className="ui-git-graph__line" data-cat={l.cat} d={l.d} />
                ))}
                {mk.ring && (
                  <path className="ui-git-graph__ring" data-cat={mk.ring.cat} d={mk.ring.d} />
                )}
                <path className="ui-git-graph__node" data-cat={mk.node.cat} d={mk.node.d} />
              </svg>
              <span className="ui-git-graph__message">
                {(c.refs || []).map((n) => (
                  <Tag key={n} tone="neutral" className="ui-git-graph__ref" data-cat={k}>
                    <i className="ui-git-graph__dot" aria-hidden="true" />
                    {n}
                  </Tag>
                ))}
                <span className="ui-git-graph__text">{c.message}</span>
              </span>
              <span className="ui-git-graph__id">{c.id.slice(0, 7)}</span>
              <span className="ui-git-graph__date">{c.date}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
