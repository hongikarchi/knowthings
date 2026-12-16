import type { HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import '../../lib/ui/topics/form.css';
import '../../lib/ui/topics/loading.css';
import '../../lib/ui/topics/content.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';
import { Button } from '../button/Button';
import { ProgressBar } from '../progress-bar/ProgressBar';

/** 사진 첨부 (Photo attachment): one photo being put up with a text, before it is sent: its thumbnail, its name and
    size (or how far it has gone up, or that it failed, with a button to try again), a caption field and a remove
    button. Registry: `photo-attachment` in src/lib/ui/topics/content.ts. The upload itself is the host's: it sets
    `state` and `progress`, and answers `onRetry` and `onRemove`. */
export interface PhotoAttachmentProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  state?: 'done' | 'uploading' | 'failed';
  /** Whether the caption is written, for pictures; on a live screen it follows `captionContent`. */
  caption?: 'empty' | 'filled';
  /** The thumbnail: an `<img>` of the photo, cropped to the square. */
  children?: ReactNode;
  /** The file name; it also names the field and the buttons. */
  name: string;
  /** The file size, as it is shown (`1.8MB`). */
  fileSize?: string;
  /** How far it has gone up, 0 to 100, while `state` is `uploading`. */
  progress?: number;
  /** The caption written so far. */
  captionContent?: string;
  onCaptionChange?: (caption: string) => void;
  /** The host takes the photo away and moves the focus (to the next photo's remove button, or the field). */
  onRemove?: () => void;
  onRetry?: () => void;
}

export function PhotoAttachment({
  state = 'done',
  caption,
  children,
  name,
  fileSize,
  progress = 0,
  captionContent,
  onCaptionChange,
  onRemove,
  onRetry,
  className,
  ...rest
}: PhotoAttachmentProps) {
  const filled = caption ?? (captionContent ? 'filled' : 'empty');
  return (
    <div
      className={cx('ui-photo-attachment', className)}
      {...dataProps({ state, caption: filled })}
      {...rest}
    >
      <span className="ui-photo-attachment__thumb">{children}</span>
      <div className="ui-photo-attachment__body">
        <div className="ui-photo-attachment__head">
          <span className="ui-photo-attachment__name" title={name}>
            {name}
          </span>
          {state === 'uploading' ? (
            <ProgressBar size="s" value={progress}>
              {/* the bar is named by its label: the file name for a screen reader, then the shown words */}
              <span className="ui-vh">{name} </span>올리는 중
            </ProgressBar>
          ) : state === 'failed' ? (
            <>
              <span className="ui-help" data-tone="error">
                {uiIcon('alert', 's')}올리지 못했습니다
              </span>
              <Button
                variant="ghost"
                size="s"
                icon="start"
                iconContent={uiIcon('refresh')}
                aria-label={`${name} 다시 올리기`}
                onClick={onRetry}
              >
                다시 올리기
              </Button>
            </>
          ) : (
            fileSize != null && (
              <span className="ui-photo-attachment__size ui-tabular">{fileSize}</span>
            )
          )}
          {/* says when the photo went up or failed; empty while it goes up */}
          <span className="ui-vh" role="status">
            {state === 'done' ? '올렸습니다' : state === 'failed' ? '올리지 못했습니다' : ''}
          </span>
        </div>
        <input
          className="ui-input ui-photo-attachment__caption"
          type="text"
          placeholder="사진 설명"
          aria-label={`${name} 설명`}
          value={captionContent}
          onChange={onCaptionChange ? (e) => onCaptionChange(e.target.value) : undefined}
          readOnly={captionContent !== undefined && !onCaptionChange}
        />
      </div>
      <Button
        variant="ghost"
        size="s"
        icon="only"
        iconContent={uiIcon('close')}
        aria-label={`${name} 빼기`}
        onClick={onRemove}
      />
    </div>
  );
}
