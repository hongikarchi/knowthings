import { createContext, useContext, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** The status of a work item: five open ones and closed. `blocked` waits for someone to clear it; `hold` was set
    aside on purpose, so it has no hue. */
export type WorkStatus = 'todo' | 'doing' | 'review' | 'blocked' | 'hold' | 'closed';

/** The sign of each status, as the registry's status tag draws it. */
export const statusSigns: Record<WorkStatus, string> = {
  todo: 'circle',
  doing: 'clock',
  review: 'eye',
  blocked: 'x-circle',
  hold: 'pause',
  closed: 'check-circle',
};

/** The word of each status, as the registry writes it. */
export const statusWords: Record<WorkStatus, string> = {
  todo: '할 일',
  doing: '진행 중',
  review: '검토 중',
  blocked: '막힘',
  hold: '보류',
  closed: '닫힘',
};

/** A project's own words for the statuses (`{ closed: '완료' }`), given once around its screens: every status tag and
    status count under it says them where it has no label of its own. A status left out keeps its word. */
export const StatusWords = createContext<Partial<Record<WorkStatus, string>>>({});

/** The word of a status where it is drawn. */
export const useStatusWord = (status: WorkStatus): string =>
  useContext(StatusWords)[status] ?? statusWords[status];

/** 작업 상태 태그 (Status tag): the status of one work item; the word, its sign and its hue always come together; not
    pressed. Registry: `status-tag` in src/lib/ui/topics/basics.ts. */
export interface StatusTagProps extends HTMLAttributes<HTMLSpanElement> {
  status?: WorkStatus;
  /** The label; by default (or when empty) the status word, the project's own where `StatusWords` gives one. */
  children?: ReactNode;
}

export function StatusTag({ status = 'todo', children, className, ...rest }: StatusTagProps) {
  const word = useStatusWord(status);
  return (
    <span className={cx('ui-status-tag', className)} {...dataProps({ status })} {...rest}>
      {uiIcon(statusSigns[status] ?? 'circle')}
      {children === '' || children == null ? word : children}
    </span>
  );
}
