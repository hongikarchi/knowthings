import type { SVGAttributes } from 'react';
import '../../lib/ui/ui.css';
import { iconDefs } from '../../lib/ui/icons';
import { cx, dataProps } from '../../lib/ui/react';

/** 아이콘 (Icon): a line icon by its name (the names, with their Figma names, are `icons` in
    src/lib/catalog/catalog.json). Registry: `icon` in src/lib/ui/topics/basics.ts; drawn as UI.icon draws it. It is
    hidden from screen readers unless given an `aria-label` or `aria-labelledby`, which makes it an image. The names
    are the shared table of src/lib/ui/icons.ts; an icon a topic adds for itself is not one of them. */
export interface IconProps extends Omit<
  SVGAttributes<SVGSVGElement>,
  'children' | 'dangerouslySetInnerHTML'
> {
  /** The icon's name (`chevron-right`). */
  name: string;
  size?: 'm' | 's' | 'l';
}

export function Icon({ name, size = 'm', className, ...rest }: IconProps) {
  const named = rest['aria-label'] != null || rest['aria-labelledby'] != null;
  if (!iconDefs[name]) console.warn(`Icon: no icon named "${name}"`);
  return (
    <svg
      className={cx('ui-icon', className)}
      {...dataProps({ size })}
      viewBox="0 0 24 24"
      {...(named ? { role: 'img' } : { 'aria-hidden': true })}
      {...rest}
      dangerouslySetInnerHTML={{ __html: iconDefs[name] || '' }}
    />
  );
}
