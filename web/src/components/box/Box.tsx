import { useId, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 상자 (Box): a hairline box that holds rows a person presses one by one, or a short text; it is not pressed itself
    (a thing pressed as a whole is a `Card`). Registry: `box` in src/lib/ui/topics/basics.ts. It is a section, named by
    its heading; without one give `aria-label` where it needs a name. */
export interface BoxProps extends Omit<HTMLAttributes<HTMLElement>, 'content'> {
  /** `rows` holds a `List` (a hairline is drawn between its rows); `text` holds words, with the card's margin. */
  content?: 'rows' | 'text';
  /** `quiet` stands back from the page on the quiet ground. */
  ground?: 'surface' | 'quiet';
  /** The title, at the head's start. The head is drawn when there is a heading or an action. */
  heading?: ReactNode;
  /** The heading's level in the page; 2 by default. */
  headingLevel?: 2 | 3 | 4;
  /** What is pressed at the head's end: a small `Button`, a `Kebab`. */
  action?: ReactNode;
  /** A quiet line under the content. */
  foot?: ReactNode;
  /** What the box holds. */
  children?: ReactNode;
}

const given = (x: ReactNode) => x != null && x !== false && x !== '';

export function Box({
  content = 'rows',
  ground = 'surface',
  heading,
  headingLevel = 2,
  action,
  foot,
  children,
  className,
  ...rest
}: BoxProps) {
  const id = useId();
  const Title = `h${headingLevel}` as const;
  return (
    <section
      className={cx('ui-box', className)}
      {...dataProps({ content, ground })}
      {...(given(heading) ? { 'aria-labelledby': id } : {})}
      {...rest}
    >
      {(given(heading) || given(action)) && (
        <div className="ui-box__head">
          {given(heading) && (
            <Title className="ui-box__title" id={id}>
              {heading}
            </Title>
          )}
          {given(action) && <div className="ui-box__action">{action}</div>}
        </div>
      )}
      <div className="ui-box__content">{children}</div>
      {given(foot) && <div className="ui-box__foot">{foot}</div>}
    </section>
  );
}
