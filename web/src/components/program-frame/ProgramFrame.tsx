import { createContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useClosing } from '../../lib/use-closing';
import { useMedia } from '../../lib/use-media';
import { useStored } from '../../lib/use-stored';
import { AppFrame } from '../app-frame/AppFrame';
import { ProgramMenu, type MenuItem, type ProgramMenuProps } from '../program-menu/ProgramMenu';
import './ProgramFrame.css';

/** Where a screen's Workspace tells the frame that its right column stands beside it. */
export const RightColumn = createContext<(beside: boolean) => void>(() => {});

export interface ProgramFrameProps extends Pick<ProgramMenuProps, 'items' | 'foot' | 'place'> {
  /** The name the folded state is remembered by on this PC. */
  program: string;
  /** A list inside the menu, under its places. `close` folds a menu that lies over the screen. */
  list?: (close: () => void) => ReactNode;
  children: ReactNode;
}

/** The window of both programs: the side menu that folds, and the screen. The unfolded menu stands beside the screen
    only where that leaves the screen its room: not in a narrow window, and beside a right column only in a wide one.
    Elsewhere its icons stay and it opens over the screen. */
export function ProgramFrame({ program, items, foot, list, children, ...menu }: ProgramFrameProps) {
  const notNarrow = useMedia('(width >= 64rem)');
  const wide = useMedia('(width >= 80rem)');
  const [rightColumn, setRightColumn] = useState(false);
  const room = rightColumn ? wide : notNarrow;
  const [folded, setFolded] = useStored<boolean>(`${program}.menu-folded`, false);
  const [opened, setOpened] = useState(false);
  const over = opened && !room;
  const box = useRef<HTMLDivElement>(null);

  const close = () => setOpened(false);
  useClosing(over, close);
  useEffect(() => {
    if (room) setOpened(false);
  }, [room]);
  useEffect(() => {
    if (over) box.current?.focus();
  }, [over]);

  const closing = (select: () => void) => () => {
    close();
    select();
  };
  const draw = (isFolded: boolean, onFold: (folded: boolean) => void) => (
    <ProgramMenu
      {...menu}
      items={items.map((item): MenuItem => ({ ...item, onSelect: closing(item.onSelect) }))}
      foot={{ ...foot, onSettings: closing(foot.onSettings) }}
      folded={isFolded}
      onFold={onFold}
    >
      {list?.(close)}
    </ProgramMenu>
  );
  return (
    <RightColumn value={setRightColumn}>
      <AppFrame
        skipLink="true"
        sideLabel="메뉴"
        side={room ? draw(folded, setFolded) : draw(true, () => setOpened(true))}
      >
        {children}
      </AppFrame>
      {over && (
        <>
          <div className="kt-frame__scrim" onClick={close} />
          <div ref={box} className="kt-frame__menu" tabIndex={-1} role="dialog" aria-label="메뉴">
            {draw(false, close)}
          </div>
        </>
      )}
    </RightColumn>
  );
}
