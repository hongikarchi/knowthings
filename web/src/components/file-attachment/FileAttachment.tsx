import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type DragEventHandler,
  type HTMLAttributes,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/ai.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** A file attached: its name, its size (bytes, or already written), whether it is a picture, and while it uploads
    how far it has come in percent (left out, it is done). */
export interface AttachedFile {
  name: string;
  size: number | string;
  image?: boolean;
  progress?: number;
}

/** Bytes as the registry writes them, in MB with one decimal. */
const mb = (b: number | string) => (typeof b === 'string' ? b : `${(b / 1048576).toFixed(1)}MB`);

/** 파일 첨부 (File attachment): the question box of an assistant with the files attached above it. Registry:
    `file-attachment` in src/lib/ui/topics/ai.ts. The clip opens the computer's file chooser; files dragged onto the
    box are taken too, and while they are over it the box says 여기에 놓기. Each file is a chip with its size and a
    cross that takes it away (the focus then goes to the next cross, or to the question when none is left); an
    uploading one has a bar. The question box is the element a person acts on: `ref`, `aria-*`, `name`, `disabled`,
    `maxLength`, its other handlers and attributes go to the textarea, and its text is `value`, `defaultValue` and
    `onChange`. `className` and the drag handlers go to the root, the box files are dropped on. */
export interface FileAttachmentProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'onChange' | 'value' | 'defaultValue' | 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'
> {
  /** A shown state, for pictures; on a live screen `dropping` comes from a drag over the box and an uploading
      chip from its file's `progress`. */
  state?: 'default' | 'uploading' | 'dropping';
  /** The files attached. Given, they are controlled; left out, the box keeps the ones chosen or dropped. */
  files?: AttachedFile[];
  /** Called with the files chosen with the clip or dropped on the box. */
  onFiles?: (files: File[]) => void;
  /** Called with the index of the file whose cross is pressed. */
  onRemove?: (index: number) => void;
  /** What may be attached, for the file chooser (`image/*,.pdf`). */
  accept?: string;
  /** The question. Given, it is controlled; left out, the box keeps its own from `defaultValue`. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  /** The question box's name for a screen reader, when no `aria-label` or `aria-labelledby` is given. */
  label?: string;
  /** Class of the root, the box files are dropped on. */
  className?: string;
  onDragEnter?: DragEventHandler<HTMLDivElement>;
  onDragOver?: DragEventHandler<HTMLDivElement>;
  onDragLeave?: DragEventHandler<HTMLDivElement>;
  onDrop?: DragEventHandler<HTMLDivElement>;
  ref?: Ref<HTMLTextAreaElement>;
}

export function FileAttachment({
  state = 'default',
  files,
  onFiles,
  onRemove,
  accept,
  value,
  defaultValue,
  onChange,
  placeholder = '파일에 대해 물어보세요',
  label = '질문',
  className,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  ref,
  ...rest
}: FileAttachmentProps) {
  const [own, setOwn] = useState<AttachedFile[]>([]);
  const shown = files ?? own;
  const [ownText, setOwnText] = useState(defaultValue ?? '');
  const [depth, setDepth] = useState(0);
  const chooser = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLTextAreaElement | null>(null);
  /* a cross pressed: its index and how many chips there were, so the focus moves once the chip is gone */
  const removed = useRef<{ at: number; count: number } | null>(null);
  useEffect(() => {
    const r = removed.current;
    if (!r || !box.current) return;
    const crosses = box.current.querySelectorAll<HTMLButtonElement>(
      '.ui-file-attachment__chip > button',
    );
    if (crosses.length >= r.count) return;
    removed.current = null;
    (crosses[Math.min(r.at, crosses.length - 1)] ?? question.current)?.focus();
  });
  const take = (list: FileList | null | undefined) => {
    const got = list ? [...list] : [];
    if (!got.length) return;
    if (files === undefined)
      setOwn((o) => [
        ...o,
        ...got.map((f) => ({ name: f.name, size: f.size, image: f.type.startsWith('image') })),
      ]);
    onFiles?.(got);
  };
  return (
    <div
      ref={box}
      className={cx('ui-file-attachment', className)}
      {...dataProps({ state: depth > 0 ? 'dropping' : state })}
      onDragEnter={(e: DragEvent<HTMLDivElement>) => {
        onDragEnter?.(e);
        e.preventDefault();
        setDepth((d) => d + 1);
      }}
      onDragOver={(e: DragEvent<HTMLDivElement>) => {
        onDragOver?.(e);
        e.preventDefault();
      }}
      onDragLeave={(e: DragEvent<HTMLDivElement>) => {
        onDragLeave?.(e);
        setDepth((d) => Math.max(0, d - 1));
      }}
      onDrop={(e: DragEvent<HTMLDivElement>) => {
        onDrop?.(e);
        e.preventDefault();
        setDepth(0);
        take(e.dataTransfer?.files);
      }}
    >
      <div className="ui-file-attachment__chips">
        {shown.map((f, i) => {
          const uploading = f.progress !== undefined && f.progress < 100;
          return (
            <span
              key={`${f.name}-${i}`}
              className="ui-file-attachment__chip"
              data-state={uploading ? 'uploading' : 'done'}
            >
              {uiIcon(f.image ? 'image' : 'file')}
              <span className="ui-file-attachment__name">{f.name}</span>
              <i className="ui-tabular">{mb(f.size)}</i>
              <button
                type="button"
                aria-label={`${f.name} 빼기`}
                onClick={() => {
                  removed.current = { at: i, count: shown.length };
                  if (files === undefined) setOwn((o) => o.filter((_, j) => j !== i));
                  onRemove?.(i);
                }}
              >
                {uiIcon('close')}
              </button>
              {uploading && (
                <span
                  className="ui-file-attachment__bar"
                  style={{ '--_at': `${f.progress}%` } as HTMLAttributes<HTMLSpanElement>['style']}
                ></span>
              )}
            </span>
          );
        })}
      </div>
      <textarea
        ref={(el) => {
          // the component's own ref and the caller's, if any
          question.current = el;
          if (typeof ref === 'function') ref(el);
          else if (ref) ref.current = el;
        }}
        rows={1}
        aria-label={rest['aria-labelledby'] ? undefined : label}
        placeholder={placeholder}
        value={value ?? ownText}
        onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
          if (value === undefined) setOwnText(e.target.value);
          onChange?.(e.target.value);
        }}
        {...rest}
      />
      <div className="ui-file-attachment__foot">
        <button
          type="button"
          className="ui-file-attachment__add"
          aria-label="파일 붙이기"
          onClick={() => chooser.current?.click()}
        >
          {uiIcon('paperclip')}
        </button>
        <input
          ref={chooser}
          type="file"
          className="ui-vh"
          tabIndex={-1}
          aria-hidden="true"
          multiple
          accept={accept}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            take(e.target.files);
            e.target.value = '';
          }}
        />
        <span className="ui-file-attachment__hint">끌어다 놓아도 됩니다</span>
      </div>
      <span className="ui-file-attachment__drop" aria-hidden="true">
        {uiIcon('upload')}여기에 놓기
      </span>
    </div>
  );
}
