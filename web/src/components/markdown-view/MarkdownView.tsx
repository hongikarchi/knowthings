import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/content.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 마크다운 보기 (Markdown view): what a person wrote in markdown, shown with its headings, lists, tasks, links and
    pictures. Registry: `markdown-view` in src/lib/ui/topics/content.ts. The text is a markdown renderer's output, given
    as `children` (a renderer that writes React elements) or as `html` (one that writes an HTML string); the component
    adds no markup of its own inside it. Inside a screen with its own title, tell the renderer to start headings at h2. */
export interface MarkdownViewProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'children' | 'dangerouslySetInnerHTML'
> {
  density?: 'regular' | 'compact';
  /** `checkable` enables the task checkboxes and reports each press through `onTaskChange`; `read-only` disables
      them. */
  tasks?: 'checkable' | 'read-only';
  /** A shown state of the first checkable task, for pictures; on a live screen hover and focus come from CSS. */
  state?: 'default' | 'hover' | 'focus';
  /** The renderer's HTML. Only HTML the host trusts or has sanitised: it is put in as it is. A pressed task box is
      put back at once after `onTaskChange`: its checked state is the source's, and it changes when the host renders
      the new HTML (focus then returns to the task at the same place). */
  html?: string;
  /** The renderer's React output, when `html` is not given. A box the renderer writes with `checked` is held to the
      source by React; one without keeps the press until the host renders again. */
  children?: ReactNode;
  /** Called when a task is pressed, with its place among the tasks (from 0, in reading order) and its new value. The
      host owns the source in both modes: it writes the change back into the markdown and renders it again. */
  onTaskChange?: (index: number, checked: boolean) => void;
}

/** The task checkboxes of a rendered text, as markdown renderers write them: bare in the item (GitHub), in a
    paragraph of a loose item, or inside a label (as the registry's samples do). A box deeper in an item is not a
    task, so it never shifts the tasks' places. */
export const TASK_BOXES =
  'li > input[type="checkbox"], li > p > input[type="checkbox"], li > label > input[type="checkbox"]';

const taskBoxes = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLInputElement>(TASK_BOXES));

/** The text a task box is named after: its item's own text up to its sub-list, trimmed. */
export function itemText(
  nodes: ArrayLike<{ nodeName: string; textContent: string | null }>,
): string {
  let text = '';
  for (const n of Array.from(nodes)) {
    if (/^(UL|OL)$/i.test(n.nodeName)) break;
    text += n.textContent || '';
  }
  return text.trim();
}

/** The mark on a name the component wrote itself, so it is written again when the text changes and a name the
    caller gave is left alone. */
const OWN_NAME = 'data-task-name';

/** A bare task checkbox (GitHub writes "<input> text" with no label) takes its item's text as its name, so a screen
    reader says what is ticked; the same as UI.part('markdown-view') in src/lib/ui/topics/content.ts. */
function nameTask(box: HTMLInputElement) {
  const own = box.hasAttribute(OWN_NAME);
  const drop = () => {
    box.removeAttribute('aria-label');
    box.removeAttribute(OWN_NAME);
  };
  if (box.closest('label')) {
    if (own) drop();
    return;
  }
  if (box.hasAttribute('aria-label') && !own) return;
  const text = itemText(box.parentElement!.childNodes);
  if (!text) {
    if (own) drop();
    return;
  }
  box.setAttribute('aria-label', text);
  box.setAttribute(OWN_NAME, '');
}

export function MarkdownView({
  density = 'regular',
  tasks = 'checkable',
  state = 'default',
  html,
  children,
  onTaskChange,
  className,
  ...rest
}: MarkdownViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  // The latest props for the change listener, which is added once.
  const latest = useRef({ html, onTaskChange });
  latest.current = { html, onTaskChange };
  // The task last pressed while focus was in the view: its place, and the box, to tell when the box was replaced.
  const pressed = useRef<{ index: number; box: HTMLInputElement } | null>(null);

  // A native click listener on the root. React's own onChange does not reach boxes put in by `html`, and a native
  // `change` comes too late: React has already put a controlled box back to its prop by then. A click (a press or
  // the space key) reaches this listener before React's, at the page's root, with the box already showing its new
  // value.
  useEffect(() => {
    const root = ref.current!;
    const onClick = (e: MouseEvent) => {
      const box = e.target as HTMLInputElement;
      if (box.type !== 'checkbox' || box.disabled) return;
      const index = taskBoxes(root).indexOf(box);
      if (index < 0) return;
      if (root.contains(document.activeElement)) pressed.current = { index, box };
      latest.current.onTaskChange?.(index, box.checked);
      // HTML mode: the source decides. Cancelling the click puts the box back (and no change event follows); it shows
      // the press when the host renders the new HTML.
      if (latest.current.html !== undefined) e.preventDefault();
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, []);

  // After every render, since the renderer's output may have changed: name the bare tasks, enable or disable them as
  // `tasks` says, put the shown state on the first one that can be pressed, and give focus back to the pressed task
  // when its box was replaced and focus was lost with it (not when the person has moved on).
  useEffect(() => {
    const root = ref.current!;
    const boxes = taskBoxes(root);
    let first = true;
    for (const box of boxes) {
      nameTask(box);
      box.disabled = tasks === 'read-only';
      box.removeAttribute('data-state');
      if (first && !box.disabled && state !== 'default') box.setAttribute('data-state', state);
      if (!box.disabled) first = false;
    }
    const was = pressed.current;
    pressed.current = null;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (was && !root.contains(was.box) && lost) boxes[was.index]?.focus();
  });
  return (
    <div
      ref={ref}
      className={cx('ui-markdown-view', className)}
      {...dataProps({ density, tasks })}
      {...(html !== undefined ? { dangerouslySetInnerHTML: { __html: html } } : {})}
      {...rest}
    >
      {html !== undefined ? undefined : children}
    </div>
  );
}
