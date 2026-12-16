import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/list-views.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 그리드 뷰 (Grid view): things as tiles of one size, the picture over the name; its tiles are GridViewTiles.
    Registry: `grid-view` in src/lib/ui/topics/list-views.ts. */
export interface GridViewProps extends HTMLAttributes<HTMLDivElement> {
  size?: 'm' | 's';
  /** A shown state of a tile, for pictures; a live tile is selected with GridViewTile's `selected`. */
  state?: 'default' | 'hover' | 'selected';
  /** The tiles: GridViewTiles. */
  children?: ReactNode;
}

export function GridView({
  size = 'm',
  state = 'default',
  children,
  className,
  ...rest
}: GridViewProps) {
  return (
    <div className={cx('ui-grid-view', className)} {...dataProps({ size, state })} {...rest}>
      {children}
    </div>
  );
}

/** One tile of a GridView: a button with the picture in a hairline frame and the name under it. */
export interface GridViewTileProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The picture: an <img> or an <svg>, cut to the frame. */
  thumbnail?: ReactNode;
  /** The current tile: written as aria-current="true", as the registry's pick does. */
  selected?: boolean;
  /** A shown state of this tile, for pictures. */
  state?: 'default' | 'hover' | 'selected';
  /** The name. */
  children?: ReactNode;
}

export function GridViewTile({
  thumbnail,
  selected,
  state = 'default',
  children,
  className,
  type = 'button',
  ...rest
}: GridViewTileProps) {
  return (
    <button
      type={type}
      className={cx('ui-grid-view__tile', className)}
      {...(state !== 'default' ? { 'data-state': state } : {})}
      {...(selected ? { 'aria-current': true } : {})}
      {...rest}
    >
      <span className="ui-grid-view__pic">{thumbnail}</span>
      <span className="ui-grid-view__name">{children}</span>
    </button>
  );
}
