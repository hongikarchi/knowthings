import { useId, useRef, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/navigation.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 앱 틀 (App frame): the window of a program or a web screen. It fills the window and only the screen (and a column
    that runs long) scrolls. The screen and the aside stack what is put in them in a column, a role gap apart, so a page
    needs no layout code; a StickyHeader put first in the screen is its title row.
    Two forms (`form`): the PC form is the rail, the side column, the top bar over the screen and the aside; the phone
    form is the top bar, the one screen and the tab bar at the bottom, and shows no rail, side column or aside (the page
    puts the list or the detail into the screen, with a BackNavigation first in the top bar a level down). `auto`
    switches between them at `--screen-pc-from`, in CSS alone. On a phone the frame keeps clear of the notch and the
    rounded corners when the page's viewport meta has `viewport-fit=cover`.
    With `skipLink="true"` a link is the first thing in the frame, so the first thing the keyboard reaches; it is not
    seen until then, and pressing it moves the focus to the screen (`main`), past the rail, the side column and the
    top bar. Off by default: a frame without it is drawn exactly as before.
    Registry: `app-frame` in src/lib/ui/topics/navigation.ts. */
export interface AppFrameProps extends HTMLAttributes<HTMLDivElement> {
  /** The form: `pc` (the default), `phone`, or `auto` (phone below `--screen-pc-from`, PC from it up). */
  form?: 'pc' | 'phone' | 'auto';
  /** A column at the right, `--screen-aside` wide, filled with `asideContent`. PC form only. */
  aside?: 'none' | 'right';
  /** An icon rail at the far left, filled with `railContent` (a TabBar with `side="left"`): `--screen-rail` wide, wider
      for a rail with names (`labels="true"`). PC form only. */
  rail?: 'false' | 'true';
  /** The side column (`--screen-side` wide): the places of the program, a nav. PC form only. Not drawn when not given;
      the screen then takes its room. */
  side?: ReactNode;
  /** The top bar over the screen; on a phone, the screen's sticky header. Not drawn when not given; the screen then
      reaches the top. */
  topBar?: ReactNode;
  /** The column at the right, shown with `aside="right"`. */
  asideContent?: ReactNode;
  /** The icon rail, shown with `rail="true"`. */
  railContent?: ReactNode;
  /** What a screen reader calls the side column; by default '곳', the catalogue's name. */
  sideLabel?: string;
  /** What a screen reader calls the aside; by default '자세히', the catalogue's name. */
  asideLabel?: string;
  /** The tab bar at the bottom of the phone form (a TabBar with `side="bottom"`); not drawn with `form="pc"`. */
  tabBar?: ReactNode;
  /** A link first in the frame that takes the keyboard's focus to the screen; hidden until it is focused. */
  skipLink?: 'false' | 'true';
  /** The skip link's words; by default '본문으로 건너뛰기', the catalogue's. */
  skipLabel?: string;
  /** The screen. */
  children?: ReactNode;
}

/** Whether a slot was filled. Only `undefined`, `null`, a boolean and `''` count as not given: an empty fragment, an
    empty array or a component that renders nothing still draws its column or bar, and `0` is drawn as "0". */
const given = (node: ReactNode): boolean =>
  node !== undefined && node !== null && typeof node !== 'boolean' && node !== '';

export function AppFrame({
  form = 'pc',
  aside = 'none',
  rail = 'false',
  side,
  topBar,
  asideContent,
  railContent,
  tabBar,
  skipLink = 'false',
  skipLabel = '본문으로 건너뛰기',
  sideLabel = '곳',
  asideLabel = '자세히',
  children,
  className,
  ...rest
}: AppFrameProps) {
  const screenId = useId();
  const screen = useRef<HTMLElement>(null);
  const skip = skipLink === 'true';
  return (
    <div
      className={cx('ui-app-frame', className)}
      {...dataProps({ form, aside, rail })}
      {...(skip ? { 'data-skip-link': 'true' } : {})}
      {...rest}
    >
      {skip && (
        <a
          className="ui-app-frame__skip"
          href={`#${screenId}`}
          onClick={(e) => {
            // the focus moves; the page's address stays as it is
            e.preventDefault();
            screen.current?.focus();
          }}
        >
          {skipLabel}
        </a>
      )}
      {rail === 'true' && <div className="ui-app-frame__rail">{railContent}</div>}
      {given(side) && (
        <nav className="ui-app-frame__side" aria-label={sideLabel || undefined}>
          {side}
        </nav>
      )}
      {given(topBar) && <header className="ui-app-frame__top">{topBar}</header>}
      <main
        className="ui-app-frame__screen"
        {...(skip ? { id: screenId, tabIndex: -1, ref: screen } : {})}
      >
        {children}
      </main>
      {aside === 'right' && (
        <aside className="ui-app-frame__aside" aria-label={asideLabel || undefined}>
          {asideContent}
        </aside>
      )}
      {form !== 'pc' && <div className="ui-app-frame__tab-bar">{tabBar}</div>}
    </div>
  );
}
