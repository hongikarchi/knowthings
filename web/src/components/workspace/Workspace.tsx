import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { uiIcon } from '../../lib/ui/react';
import { useClosing } from '../../lib/use-closing';
import { useMedia } from '../../lib/use-media';
import { useStored } from '../../lib/use-stored';
import { Button } from '../button/Button';
import { RightColumn } from '../program-frame/ProgramFrame';
import { SplitPane, SplitView } from '../split-view/SplitView';
import './Workspace.css';

export interface WorkspaceProps {
  /** The right column, the one place where material shows: a DetailPanel, given what closes it. Left out, the screen
      has the whole room. */
  material?: ((close: () => void) => ReactNode) | null | false;
  /** What the column holds now (출처 2개): the name of the button that unfolds it. */
  label: string;
  /** With it the column is closed for good by the screen (an opened document); without it the column folds to a
      button, which the PC remembers. */
  onClose?: () => void;
  /** Raised by the screen when a press asks for the column: it unfolds, or opens over the screen. */
  request?: number;
  children: ReactNode;
}

/** A screen and its right column. The border between them is dragged. In a narrow window the column opens over the
    screen. */
export function Workspace({ material, label, onClose, request = 0, children }: WorkspaceProps) {
  const notNarrow = useMedia('(width >= 64rem)');
  const [folded, setFolded] = useStored<boolean>('material-folded', false);
  const [width, setWidth] = useStored<number>('material-width', 448);
  const [opened, setOpened] = useState(false);
  const beside = !!material && notNarrow && (!!onClose || !folded);
  const over = !!material && !notNarrow && (!!onClose || opened);
  const rail = !!material && !onClose && !beside;
  const box = useRef<HTMLDivElement>(null);

  const open = () => (notNarrow ? setFolded(false) : setOpened(true));
  const close = () => {
    if (onClose) onClose();
    else if (notNarrow) setFolded(true);
    else setOpened(false);
  };
  const asked = useRef(request);
  useEffect(() => {
    if (asked.current === request) return;
    asked.current = request;
    open();
    // only a new request opens it, not a change of the window's width
  }, [request]);

  useClosing(over || (beside && !!onClose), close);
  useEffect(() => {
    if (over) box.current?.focus();
  }, [over]);
  const tellFrame = useContext(RightColumn);
  useLayoutEffect(() => {
    tellFrame(beside);
    return () => tellFrame(false);
  }, [beside, tellFrame]);

  return (
    <>
      <SplitView
        className="kt-workspace"
        data-column={beside ? 'open' : rail ? 'folded' : 'none'}
        form="pc"
        narrow="end"
        resizable={beside ? 'true' : 'false'}
        width={width}
        least={320}
        most={720}
        otherLeast={416}
        onWidthChange={setWidth}
        dividerLabel="자료 칸의 너비"
        start={<SplitPane side="start">{children}</SplitPane>}
        end={
          beside ? (
            <SplitPane side="end" aria-label="자료">
              {material(close)}
            </SplitPane>
          ) : rail ? (
            <div className="kt-workspace__rail">
              <Button
                variant="ghost"
                size="s"
                icon="only"
                iconContent={uiIcon('panel-right')}
                aria-label={`${label} 펼치기`}
                aria-expanded={over}
                title={`${label} 펼치기`}
                onClick={open}
              />
            </div>
          ) : undefined
        }
      />
      {over && (
        <div ref={box} className="kt-workspace__over" tabIndex={-1} role="dialog" aria-label="자료">
          {material(close)}
        </div>
      )}
    </>
  );
}
