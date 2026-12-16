import { useState, type HTMLAttributes, type Ref } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/loading.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 프로그레시브 이미지 (Progressive image): a small blurred version of a picture first, the full picture faded in
    over it once it has loaded. Registry: `progressive-image` in src/lib/ui/topics/loading.ts. The root is the
    picture for a screen reader (role="img", named by `alt`, with 받는 중 while it loads); the two images inside are
    hidden from it. `className`, `ref` and the root's attributes go to the root. */
export interface ProgressiveImageProps extends HTMLAttributes<HTMLDivElement> {
  /** A shown state, for pictures; on a live screen `loaded` comes from the full image's load event. */
  state?: 'loading' | 'loaded';
  /** `solid` shows the grey ground in place of the blurred version. */
  placeholder?: 'blur' | 'solid';
  /** The full picture. */
  src: string;
  /** The small version shown blurred while the full picture loads (a few KB). */
  placeholderSrc?: string;
  /** What the picture shows. */
  alt: string;
  ref?: Ref<HTMLDivElement>;
}

export function ProgressiveImage({
  state = 'loading',
  placeholder = 'blur',
  src,
  placeholderSrc,
  alt,
  className,
  ...rest
}: ProgressiveImageProps) {
  /* the src that has loaded: a new src starts loading again */
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  /* the src that failed: its placeholder stays, but it is no longer said to be coming */
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const shown = loadedSrc === src ? 'loaded' : state;
  return (
    <div
      className={cx('ui-progressive-image', className)}
      {...dataProps({ state: shown, placeholder })}
      role="img"
      aria-label={shown === 'loaded' || failedSrc === src ? alt : `${alt}, 받는 중`}
      {...rest}
    >
      <span className="ui-progressive-image__low" aria-hidden="true">
        {placeholderSrc && <img src={placeholderSrc} alt="" />}
      </span>
      <span className="ui-progressive-image__full" aria-hidden="true">
        <img
          ref={(el) => {
            // a picture already in the cache may have loaded before React listens
            if (el?.complete && el.naturalWidth) setLoadedSrc(src);
          }}
          src={src}
          alt=""
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
        />
      </span>
    </div>
  );
}
