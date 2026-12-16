import { useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import '../../lib/ui/topics/list-views.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** One thing to tick off: its key, its words, and whether it starts ticked. */
export interface ChecklistItem {
  id: string;
  label: ReactNode;
  done?: boolean;
}

/** 체크리스트 (Checklist): things to tick off, with how many are done. Registry: `checklist` in
    src/lib/ui/topics/list-views.ts. Each line is a checkbox; with `progress="true"` the head shows the title, the
    count and a bar that follow the ticks, and says so with a sign when all are done. With `emphasis="remaining"`
    the lines not yet ticked lead (weight 600 in ink) and follow their boxes. `className`, `ref` and the root's
    attributes go to the root. */
export interface ChecklistProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> {
  /** `true` shows the head with the count and the bar. */
  progress?: 'true' | 'false';
  /** `remaining`: a line that is not ticked is heavier, so what is left to do leads; a ticked line stays quiet. */
  emphasis?: 'default' | 'remaining';
  /** The title in the head (제출 준비). */
  header?: ReactNode;
  /** The things to tick off, in order. */
  items: ChecklistItem[];
  /** The ids ticked. Given, the ticks are controlled; left out, the list keeps its own, starting from each item's
      `done`. */
  value?: string[];
  /** Called with the ids ticked after a box changes. */
  onChange?: (value: string[]) => void;
  ref?: Ref<HTMLDivElement>;
}

export function Checklist({
  progress = 'true',
  emphasis = 'default',
  header,
  items,
  value,
  onChange,
  className,
  ...rest
}: ChecklistProps) {
  const [own, setOwn] = useState(() => items.filter((t) => t.done).map((t) => t.id));
  const ticked = value ?? own;
  const n = items.filter((t) => ticked.includes(t.id)).length;
  const all = items.length > 0 && n === items.length;
  const tick = (id: string, on: boolean) => {
    const next = on ? [...ticked, id] : ticked.filter((x) => x !== id);
    if (value === undefined) setOwn(next);
    onChange?.(next);
  };
  return (
    <div className={cx('ui-checklist', className)} {...dataProps({ progress, emphasis })} {...rest}>
      {progress === 'true' && (
        <p className="ui-checklist__head">
          <b>{header}</b>
          <span className="ui-checklist__count" hidden={all}>
            <span data-count="">
              {n}/{items.length}
            </span>
            <i className="ui-checklist__bar">
              <i
                style={{ width: `${items.length ? Math.round((n / items.length) * 100) : 0}%` }}
              ></i>
            </i>
          </span>
          <span className="ui-checklist__done" hidden={!all}>
            {uiIcon('check')}다 했습니다
          </span>
        </p>
      )}
      <ul className="ui-checklist__items">
        {items.map((t) => (
          <li key={t.id}>
            <label className="ui-checkbox">
              <input
                type="checkbox"
                checked={ticked.includes(t.id)}
                onChange={(e) => tick(t.id, e.target.checked)}
              />
              <span className="ui-checkbox__box"></span>
              <span className="ui-checklist__text">{t.label}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
