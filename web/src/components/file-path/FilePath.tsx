import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/content.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';
import { copiedLabel, copyLabel, copySaid, splitPath } from '../../lib/ui/topics/content-path';
import { copyText } from '../../lib/ui/copy';
import { Button } from '../button/Button';

/** 파일 경로 줄 (File path): where a file or a folder is, in mono, with a copy button and a short note. A long path
    cuts its folders first, then its last name's head, and keeps the extension. Registry: `file-path` in src/lib/ui/topics/content.ts. */
export interface FilePathProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'type'
> {
  kind?: 'file' | 'folder';
  /** A shown state, for pictures: hover and focus are the copy button's; copied shows the check. */
  state?: 'default' | 'hover' | 'focus' | 'copied';
  /** The whole path; it is what is copied and the title of the cut line. */
  children: string;
  /** A short note under the path. */
  note?: ReactNode;
  /** Called after a press on the copy button, with whether the path was copied. The component says it in its own
      status line; a host may show its Toast too. */
  onCopied?: (copied: boolean) => void;
  /** The class of the line's box; every other element prop (ref, aria-*, handlers) goes to the copy button, the
      element a person acts on. */
  className?: string;
  /** The copy button. */
  ref?: Ref<HTMLButtonElement>;
}

export function FilePath({
  kind = 'file',
  state = 'default',
  children: path,
  note,
  onCopied,
  className,
  onClick,
  ...rest
}: FilePathProps) {
  const [copied, setCopied] = useState(false);
  const [said, setSaid] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pathId = useId();
  useEffect(() => () => clearTimeout(timer.current), []);
  const shown = copied ? 'copied' : state;
  const { dir, head, tail, last } = splitPath(path);
  const press = async (e: MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || state === 'copied') return;
    const ok = await copyText(path, e.currentTarget);
    setSaid(copySaid(ok));
    onCopied?.(ok);
    if (!ok) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCopied(false);
      setSaid('');
    }, 1600);
  };
  const done = shown === 'copied';
  return (
    <div className={cx('ui-file-path', className)} {...dataProps({ kind, state: shown })}>
      {uiIcon(kind === 'folder' ? 'folder' : 'file')}
      <code className="ui-file-path__path" id={pathId} title={path}>
        <span className="ui-file-path__dir">{dir}</span>
        <span className="ui-file-path__name">
          <span className="ui-file-path__head">{head}</span>
          <span className="ui-file-path__tail">{tail}</span>
        </span>
      </code>
      <Button
        variant="ghost"
        size="s"
        icon="only"
        state={state === 'hover' || state === 'focus' ? state : 'default'}
        iconContent={uiIcon(done ? 'check' : 'copy')}
        aria-label={done ? copiedLabel : copyLabel(last)}
        aria-describedby={pathId}
        {...rest}
        onClick={press}
      />
      {note != null && <span className="ui-file-path__note">{note}</span>}
      <span className="ui-vh" role="status">
        {said}
      </span>
    </div>
  );
}
