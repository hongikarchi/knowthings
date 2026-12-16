import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/form.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';

/** A file shown as uploaded: its name and its size in bytes (a `File` is one), or the size already written. */
export interface UploadedFile {
  name: string;
  size: number | string;
}

/** Bytes as the registry writes them: MB with one decimal over 1MB, else whole KB (at least 1). */
const sizeOf = (b: number | string) =>
  typeof b === 'string'
    ? b
    : b > 1048576
      ? (b / 1048576).toFixed(1) + 'MB'
      : Math.max(1, Math.round(b / 1024)) + 'KB';

/** 파일 업로드 (File upload): a dashed place to drop files on, or to press to choose them. Registry: `file-upload` in
    src/lib/ui/topics/form.ts. Empty, the root is a label around a hidden file input; with a file, a div that shows
    the first file (and how many more) with a cross that takes them away; a drop on it takes the place of the files. Dragging over is React state. `className`,
    handlers and `aria-*` go to the root, where the files are dropped; `accept`, `multiple` and `name` to the input. */
export interface FileUploadProps extends Omit<HTMLAttributes<HTMLElement>, 'onChange'> {
  /** A shown state, for pictures; on a live screen hover comes from CSS, `dragover` from a drag over the root and
      `filled` from the files. */
  state?: 'default' | 'hover' | 'dragover' | 'filled';
  /** Turned off: the input and the cross are the elements' own `disabled`, a drop is refused, and it is drawn
      turned off, with or without a file shown. */
  disabled?: boolean;
  /** The words of the empty place; by default 끌어다 놓거나 파일 고르기. Put what is pressed in a `<u>`. */
  label?: ReactNode;
  /** What may be uploaded, under the words (types, size). */
  hint?: ReactNode;
  /** The files shown. Given, they are controlled; left out, the upload keeps the ones chosen or dropped. */
  files?: UploadedFile[];
  /** Called with the files chosen or dropped. */
  onFiles?: (files: File[]) => void;
  /** Called when the cross takes the files away. */
  onRemove?: () => void;
  accept?: string;
  multiple?: boolean;
  name?: string;
}

export function FileUpload({
  state = 'default',
  disabled = false,
  label,
  hint,
  files,
  onFiles,
  onRemove,
  accept,
  multiple = true,
  name,
  className,
  onDragOver,
  onDragLeave,
  onDrop,
  ...rest
}: FileUploadProps) {
  const [own, setOwn] = useState<UploadedFile[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  /* the cross is gone once the file is taken away: the focus goes to the file input that comes back */
  useEffect(() => {
    if (refocus.current && input.current) {
      refocus.current = false;
      input.current.focus();
    }
  });
  const shown = files ?? own;
  const take = (list: FileList | null) => {
    const got = list ? [...list] : [];
    if (!got.length) return;
    if (files === undefined) setOwn(got);
    onFiles?.(got);
  };
  const first = shown[0];
  if (first || state === 'filled')
    return (
      <div
        className={cx('ui-file-upload', className)}
        {...dataProps({ state: 'filled', disabled: String(disabled) })}
        onDragOver={(e: DragEvent<HTMLElement>) => {
          onDragOver?.(e);
          e.preventDefault();
          if (disabled) e.dataTransfer.dropEffect = 'none';
        }}
        onDragLeave={onDragLeave}
        onDrop={(e: DragEvent<HTMLElement>) => {
          onDrop?.(e);
          e.preventDefault();
          if (!disabled) take(e.dataTransfer.files);
        }}
        {...rest}
      >
        {first && (
          <span className="ui-file-upload__file">
            {uiIcon('file')}
            <span>
              {first.name}
              {shown.length > 1 && ` 외 ${shown.length - 1}개`}
            </span>
            <i>{sizeOf(first.size)}</i>
            <button
              type="button"
              aria-label={`${first.name} 빼기`}
              disabled={disabled}
              onClick={() => {
                refocus.current = true;
                if (files === undefined) setOwn([]);
                onRemove?.();
              }}
            >
              {uiIcon('close', 's')}
            </button>
          </span>
        )}
      </div>
    );
  return (
    <label
      className={cx('ui-file-upload', className)}
      {...dataProps({ state: over ? 'dragover' : state, disabled: String(disabled) })}
      onDragOver={(e: DragEvent<HTMLElement>) => {
        onDragOver?.(e);
        e.preventDefault();
        if (disabled) e.dataTransfer.dropEffect = 'none';
        else setOver(true);
      }}
      onDragLeave={(e: DragEvent<HTMLElement>) => {
        onDragLeave?.(e);
        setOver(false);
      }}
      onDrop={(e: DragEvent<HTMLElement>) => {
        onDrop?.(e);
        e.preventDefault();
        setOver(false);
        if (!disabled) take(e.dataTransfer.files);
      }}
      {...rest}
    >
      <input
        ref={input}
        type="file"
        className="ui-vh"
        multiple={multiple}
        accept={accept}
        name={name}
        disabled={disabled}
        onChange={(e: ChangeEvent<HTMLInputElement>) => take(e.target.files)}
      />
      {uiIcon('upload')}
      <span className="ui-file-upload__text">
        {label ?? (
          <>
            끌어다 놓거나 <u>파일 고르기</u>
          </>
        )}
      </span>
      {hint !== undefined && <span className="ui-file-upload__hint">{hint}</span>}
    </label>
  );
}
