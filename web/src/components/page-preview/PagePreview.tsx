import {
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/content.css';
import { cx, dataProps } from '../../lib/ui/react';
import { PhotoViewer } from '../photo-viewer/PhotoViewer';

/** 문서 미리보기 (Page preview): one page of a document (a receipt, a contract, a sheet) shown small at the page's
    own proportion, as a button that opens it in the `PhotoViewer`. Registry: `page-preview` in
    src/lib/ui/topics/content.ts. The picture is fitted whole, never cropped; ISO A paper (1:√2) by default, upright
    or lying, or any `ratio`. The button is named after the file (its `aria-label`), so the picture's alt text is
    read only in the viewer. The size `s` is a thumbnail: the name and pages are not shown under it. */
export interface PagePreviewProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'title'
> {
  orient?: 'portrait' | 'landscape';
  size?: 'm' | 's';
  /** A drawn state, for pictures; a live screen leaves it out. */
  state?: 'default' | 'hover' | 'focus';
  /** The page: an `<img>` of it with alt text (`계약서 첫 쪽`), shown small here and large in the viewer. */
  children?: ReactNode;
  /** The file's name; it names the button and the viewer. */
  name: string;
  /** How many pages the document has. */
  pages?: number;
  /** Another paper's width / height (`'216 / 279'`), instead of ISO A paper; it sets `orient` (wider than high is
      lying). */
  ratio?: string;
  /** A larger picture for the viewer; the page itself when left out. */
  full?: ReactNode;
  /** What the viewer shows under the page: the caption, who put it up, when, and further buttons. */
  caption?: ReactNode;
  uploader?: string;
  time?: ReactNode;
  actions?: ReactNode;
  /** Called when the viewer opens or closes. */
  onOpenChange?: (open: boolean) => void;
  ref?: Ref<HTMLButtonElement>;
}

export function PagePreview({
  orient = 'portrait',
  size = 'm',
  state = 'default',
  children,
  name,
  pages,
  ratio,
  full,
  caption,
  uploader,
  time,
  actions,
  onOpenChange,
  className,
  style,
  onClick,
  ...rest
}: PagePreviewProps) {
  const [open, setOpen] = useState(false);
  const show = (to: boolean) => {
    setOpen(to);
    onOpenChange?.(to);
  };
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    if (!e.defaultPrevented) show(true);
  };
  /* the long side is fixed through the orientation, so a given ratio decides it */
  const [w, h] = (ratio ?? '').split('/').map(Number);
  const lying = w && h ? w > h : orient === 'landscape';
  const said = [name, pages != null ? `${pages}쪽` : null, '크게 보기'].filter(Boolean).join(', ');
  return (
    <>
      <button
        type="button"
        className={cx('ui-page-preview', className)}
        {...dataProps({ orient: lying ? 'landscape' : 'portrait', size, state })}
        style={ratio ? ({ ...style, '--_ratio': ratio } as CSSProperties) : style}
        aria-haspopup="dialog"
        aria-label={said}
        onClick={press}
        {...rest}
      >
        <span className="ui-page-preview__page">{children}</span>
        {size !== 's' && (
          <span className="ui-page-preview__meta">
            <span className="ui-page-preview__name">{name}</span>
            {pages != null && <span className="ui-page-preview__pages">{pages}쪽</span>}
          </span>
        )}
      </button>
      <PhotoViewer
        open={open}
        onClose={() => show(false)}
        title={name}
        caption={caption}
        uploader={uploader}
        time={time}
        actions={actions}
      >
        {full ?? children}
      </PhotoViewer>
    </>
  );
}
