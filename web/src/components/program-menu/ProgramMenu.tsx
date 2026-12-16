import type { ReactNode } from 'react';
import { uiIcon } from '../../lib/ui/react';
import { Avatar } from '../avatar/Avatar';
import { Badge } from '../badge/Badge';
import { Button } from '../button/Button';
import { SideNav, SideNavGroup, SideNavItem } from '../side-nav/SideNav';
import './ProgramMenu.css';

export interface MenuItem {
  id: string;
  label: string;
  /** A name of src/lib/ui/icons.ts. */
  icon: string;
  count?: number;
  onSelect: () => void;
}

/** The one row at the menu's foot, which opens the settings. */
export interface MenuFoot {
  /** The person at the PC, drawn with an avatar. */
  person?: string;
  /** The first line where there is no person. */
  title?: string;
  /** The small second line: the date of the archive, or what is happening to it. */
  note: string;
  onSettings: () => void;
}

export interface ProgramMenuProps {
  items: MenuItem[];
  foot: MenuFoot;
  /** The open place's id; `settings` is the foot's. */
  place: string;
  /** A list under the places, seen only when the menu is unfolded. */
  children?: ReactNode;
  /** Icons only, each with its name on hover and for a screen reader. */
  folded: boolean;
  onFold: (folded: boolean) => void;
}

/** The side menu of both programs: the design system's side navigation, which folds to its icons. The icons keep
    their place when it folds. */
export function ProgramMenu({ items, foot, place, children, folded, onFold }: ProgramMenuProps) {
  const row = ({ id, label, icon, count, onSelect }: MenuItem) => {
    const words = count ? `${label} ${count}개` : label;
    return (
      <SideNavItem
        key={id}
        current={id === place}
        onClick={onSelect}
        icon={
          <span className="kt-menu__icon">
            {uiIcon(icon)}
            {folded && !!count && <Badge type="dot" aria-hidden="true" />}
          </span>
        }
        count={folded ? undefined : count}
        {...(folded ? { title: words, 'aria-label': words } : {})}
      >
        {folded ? undefined : label}
      </SideNavItem>
    );
  };
  const fold = folded ? '메뉴 펼치기' : '메뉴 접기';
  const title = foot.person ?? foot.title;
  const settings = ['설정', title, foot.note].filter(Boolean).join(', ');
  const settingsRow = {
    title: settings,
    'aria-label': settings,
    current: place === 'settings',
    onClick: foot.onSettings,
  };
  return (
    <SideNav
      className="kt-menu"
      data-folded={folded}
      back={
        <>
          <div className="kt-menu__fold">
            <Button
              variant="ghost"
              size="s"
              icon="only"
              iconContent={uiIcon('panel-left')}
              aria-label={fold}
              aria-expanded={!folded}
              title={fold}
              onClick={() => onFold(!folded)}
            />
          </div>
          <SideNavGroup aria-label="주 메뉴">{items.map(row)}</SideNavGroup>
        </>
      }
      foot={
        <SideNavGroup aria-label="설정">
          {folded ? (
            <SideNavItem {...settingsRow} icon={uiIcon('settings')} />
          ) : (
            <SideNavItem
              {...settingsRow}
              className="kt-menu__person"
              icon={
                foot.person && (
                  <Avatar size="s" aria-hidden="true">
                    {foot.person.slice(0, 1)}
                  </Avatar>
                )
              }
              meta={foot.note}
              count={uiIcon('settings')}
            >
              {title}
            </SideNavItem>
          )}
        </SideNavGroup>
      }
    >
      {!folded && children}
    </SideNav>
  );
}
