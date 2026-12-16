import { useEffect, useRef, type ReactNode } from 'react';
import { useMedia } from '../../lib/use-media';
import { AppFrame } from '../app-frame/AppFrame';
import { TopTabs } from '../top-tabs/TopTabs';
import './ProgramFrame.css';

export interface Place {
  id: string;
  label: string;
  count?: number;
}

export interface ProgramFrameProps {
  /** The program's name, before its menu. */
  name: string;
  places: Place[];
  place: string;
  onPlace: (id: string) => void;
  /** Small things at the end of the menu's line: the date of the archive. */
  status?: ReactNode;
  /** The column at the left, when it is open. */
  side?: ReactNode;
  sideLabel?: string;
  /** What is opened beside the screen; over it where the window has no room for both. */
  panel?: ReactNode;
  onClosePanel?: () => void;
  children: ReactNode;
}

/** The window of both programs: the menu that is always in sight, the screen, and the panel beside it. */
export function ProgramFrame({
  name,
  places,
  place,
  onPlace,
  status,
  side,
  sideLabel,
  panel,
  onClosePanel,
  children,
}: ProgramFrameProps) {
  const roomForPanel = useMedia('(width >= 64rem)');
  const roomForAll = useMedia('(width >= 80rem)');
  const beside = side ? roomForAll : roomForPanel;
  const open = panel != null;
  const over = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onClosePanel?.();
    addEventListener('keydown', close);
    return () => {
      removeEventListener('keydown', close);
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
    // only opening and closing move the focus, not a change of the caller's handler
  }, [open]);
  useEffect(() => {
    if (open && !beside) over.current?.focus();
  }, [open, beside]);

  return (
    <>
      <AppFrame
        skipLink="true"
        side={side}
        sideLabel={sideLabel}
        aside={open && beside ? 'right' : 'none'}
        asideContent={beside ? panel : undefined}
        asideLabel="문서 내용"
        topBar={
          <>
            <b className="kt-frame__name">{name}</b>
            <TopTabs
              className="kt-frame__menu"
              panel="none"
              listLabel="메뉴"
              tabs={places}
              selected={place}
              onSelectedChange={onPlace}
            />
            <div className="kt-frame__status">{status}</div>
          </>
        }
      >
        {children}
      </AppFrame>
      {open && !beside && (
        <div
          ref={over}
          className="kt-frame__over"
          tabIndex={-1}
          role="dialog"
          aria-label="문서 내용"
        >
          {panel}
        </div>
      )}
    </>
  );
}
