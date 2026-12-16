import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/list-views.css';
import { cx, dataProps } from '../../lib/ui/react';

/** What a card's `action`, given as a function, is handed: where the card is, and the board's own move. */
export interface KanbanCardContext {
  /** The lane the card is in. */
  lane: KanbanLane;
  /** All the lanes, in order (for a menu of lanes). */
  lanes: KanbanLane[];
  /** Moves the card to that lane as a drag or the keys do: it is read out, keeps the focus and rises into its lane;
      on an uncontrolled board the board moves it, on a controlled one `onMove` is called. */
  moveTo: (laneId: string) => void;
}

/** One card: its key, its words, how it opens, and its action corner. */
export interface KanbanCard {
  id: string;
  title: ReactNode;
  /** Where the card leads: its open control is a link (`<a>`, which also takes `target` and `rel`). */
  href?: string;
  target?: string;
  rel?: string;
  /** Called when the card is pressed, before the board's `onOpen`, with the press: on a link, `preventDefault()`
      keeps the browser from following `href` (a router that goes there itself). */
  onOpen?: (e: MouseEvent<HTMLElement>) => void;
  /** The card's action corner, beside its open control and never inside it: a button part given whole (a `Kebab`
      as the trigger of a `DropdownMenu`, an icon-only ghost `Button`). Given as a function, it is handed the card's
      lane, the lanes and `moveTo`, for a menu that moves the card. */
  action?: ReactNode | ((card: KanbanCardContext) => ReactNode);
  /** Names the card for a screen reader (and in what is read out when it moves) when its `title` is not words alone:
      a title that holds a part (a `CompletionMeter`) is read as one name with the card's control, so give this. */
  'aria-label'?: string;
}

/** One lane (column): its key, its head, its name in words and its cards. The head is words (`title: string`, which
    also names the lane) or a part such as a `StatusTag` (`title` a node), and then `label` is required: it names the
    lane's region for a screen reader and is what is read out when a card moves into it. (A card is named by
    `aria-label`, as it goes onto the card's own control; a lane's name goes onto its region and into the read-out.) */
export type KanbanLane = {
  id: string;
  cards: KanbanCard[];
} & ({ title: string; label?: string } | { title: ReactNode; label: string });

/** 칸반 보드 (Kanban board): one lane per state, cards that move between them. Registry: `kanban-board` in
    src/lib/ui/topics/list-views.ts.

    A press on a card opens it (Enter on it too, and Space when it is a button): its `href`, its `onOpen`, the board's
    `onOpen`. It never moves the card. A card moves by being dragged onto another lane, with Shift and the left or
    right arrow on it (one lane at a time), or from a menu in its `action` through `moveTo`. Each card is described by
    a hidden hint that names the keys; once the card is drawn in its new lane, the move is read out in a polite line
    and the card keeps the focus (a move a controlled board's owner refuses is not read out). `className`, `ref` and
    the root's attributes go to the root. */
export interface KanbanBoardProps extends HTMLAttributes<HTMLDivElement> {
  /** A shown state, for pictures: `dragging` draws the first card as being dragged. */
  state?: 'default' | 'dragging';
  /** The lanes and their cards. Given, they are controlled (update them from `onMove`); left out, the board keeps
      its own, starting from `defaultLanes`. */
  lanes?: KanbanLane[];
  defaultLanes?: KanbanLane[];
  /** Called with the card moved and the lane it went to (never the lane it is in). */
  onMove?: (cardId: string, laneId: string) => void;
  /** Called with the card pressed and the press, after the card's own `onOpen`. */
  onOpen?: (cardId: string, e: MouseEvent<HTMLElement>) => void;
  ref?: Ref<HTMLDivElement>;
}

/** The lanes with one card taken from where it was and put at the end of lane `to`; the same lanes when the card is
    not there or already in `to`. */
export const moved = (lanes: KanbanLane[], cardId: string, to: string): KanbanLane[] => {
  const from = lanes.find((l) => l.cards.some((c) => c.id === cardId));
  if (!from || from.id === to || !lanes.some((l) => l.id === to)) return lanes;
  const card = from.cards.find((c) => c.id === cardId)!;
  return lanes.map((l) => ({
    ...l,
    cards: [...l.cards.filter((c) => c.id !== cardId), ...(l.id === to ? [card] : [])],
  }));
};

/** The lane step a key asks for on a card: -1 for Shift and the left arrow, 1 for Shift and the right, else 0. */
export const laneStep = (
  e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>,
) =>
  !e.shiftKey || e.altKey || e.ctrlKey || e.metaKey
    ? 0
    : e.key === 'ArrowLeft'
      ? -1
      : e.key === 'ArrowRight'
        ? 1
        : 0;

/** The lane's name in words: its `label`, its words, or (a part given without a label) its place. */
export const laneName = (l: KanbanLane, index: number) =>
  l.label ?? (typeof l.title === 'string' ? l.title : `${index + 1}번째 칸`);
/** What is read out when a card has moved into a lane. */
export const movedText = (card: KanbanCard, lane: KanbanLane, index: number) =>
  `${nameOf(card)}: ${laneName(lane, index)}(으)로 옮김`;
const nameOf = (c: KanbanCard) =>
  c['aria-label'] ??
  (typeof c.title === 'string' || typeof c.title === 'number' ? String(c.title) : '카드');

export function KanbanBoard({
  state = 'default',
  lanes,
  defaultLanes = [],
  onMove,
  onOpen,
  className,
  ...rest
}: KanbanBoardProps) {
  const [own, setOwn] = useState(defaultLanes);
  const shown = lanes ?? own;
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /* the last card moved rises into its lane (is-moved, list-views.css), as the registry's behaviour draws it; the
     card is drawn anew in its new lane, so a second move plays it again */
  const [last, setLast] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const hint = useId();
  const opens = useRef(new Map<string, HTMLElement>());
  /* a move asked for and not yet seen drawn: once the card is in that lane, it is read out and keeps the focus */
  const pending = useRef<{ card: string; lane: string } | null>(null);
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    const li = shown.findIndex((l) => l.cards.some((c) => c.id === p.card));
    const lane = shown[li];
    if (!lane || lane.id !== p.lane) return; /* not drawn there (yet, or refused) */
    pending.current = null;
    const card = lane.cards.find((c) => c.id === p.card)!;
    setLast(card.id);
    setSaid(movedText(card, lane, li));
    const el = opens.current.get(card.id);
    el?.focus();
    /* on a narrow board the new lane may stand at the edge, only partly in sight: bring it in */
    el?.closest('.ui-kanban-board__lane')?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
    });
  });
  const move = (cardId: string, laneId: string) => {
    if (moved(shown, cardId, laneId) === shown) return; /* already there, or no such card or lane */
    pending.current = { card: cardId, lane: laneId };
    if (lanes === undefined) setOwn((l) => moved(l, cardId, laneId));
    onMove?.(cardId, laneId);
  };
  return (
    <div className={cx('ui-kanban-board', className)} {...dataProps({ state })} {...rest}>
      <div className="ui-kanban-board__lanes">
        {shown.map((lane, li) => (
          <section
            key={lane.id}
            className="ui-kanban-board__lane"
            aria-label={laneName(lane, li)}
            {...(over === lane.id ? { 'data-over': 'true' } : {})}
            onDragOver={(e: DragEvent<HTMLElement>) => {
              if (!dragged) return;
              e.preventDefault();
              setOver(lane.id);
            }}
            onDragLeave={() => setOver((o) => (o === lane.id ? null : o))}
            onDrop={(e: DragEvent<HTMLElement>) => {
              e.preventDefault();
              setOver(null);
              /* the card is drawn anew in its lane, so the dragend of the one taken away never comes */
              setDragged(null);
              if (dragged) move(dragged, lane.id);
            }}
          >
            <h3 className="ui-kanban-board__head">
              {lane.title}
              <span className="ui-kanban-board__count">{lane.cards.length}</span>
            </h3>
            <div className="ui-kanban-board__cards">
              {lane.cards.map((c, ci) => {
                const open = {
                  ref: (el: HTMLElement | null) => {
                    if (el) opens.current.set(c.id, el);
                    else opens.current.delete(c.id);
                  },
                  className: 'ui-kanban-board__open',
                  draggable: false,
                  'aria-label': c['aria-label'],
                  'aria-describedby': hint,
                  'aria-keyshortcuts': 'Shift+ArrowLeft Shift+ArrowRight',
                  onClick: (e: MouseEvent<HTMLElement>) => {
                    c.onOpen?.(e);
                    onOpen?.(c.id, e);
                  },
                  onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
                    const step = laneStep(e);
                    if (!step) return;
                    e.preventDefault();
                    const to = shown[li + step];
                    if (to) move(c.id, to.id);
                  },
                  children: c.title,
                };
                const action =
                  typeof c.action === 'function'
                    ? c.action({ lane, lanes: shown, moveTo: (to) => move(c.id, to) })
                    : c.action;
                return (
                  <div
                    key={c.id}
                    className={cx('ui-kanban-board__card', last === c.id && 'is-moved')}
                    draggable="true"
                    {...(dragged === c.id || (state === 'dragging' && li === 0 && ci === 0)
                      ? { 'data-state': 'dragging' }
                      : {})}
                    onDragStart={(e: DragEvent<HTMLDivElement>) => {
                      setDragged(c.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDragged(null);
                      setOver(null);
                    }}
                  >
                    {c.href !== undefined ? (
                      <a {...open} href={c.href} target={c.target} rel={c.rel} />
                    ) : (
                      <button type="button" {...open} />
                    )}
                    {action != null && <span className="ui-kanban-board__action">{action}</span>}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <p className="ui-vh" id={hint}>
        Shift와 왼쪽, 오른쪽 화살표로 칸을 옮깁니다.
      </p>
      <p className="ui-vh" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
