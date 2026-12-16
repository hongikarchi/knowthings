import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
  type TableHTMLAttributes,
  type TdHTMLAttributes,
} from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/basics.css';
import { cx, dataProps } from '../../lib/ui/react';

/** 테이블 (Table): values to compare across and down, in a frame that scrolls. Its header row is TableHeads, its rows
    TableRows of TableCells, and a table of amounts may end in a total row. Registry: `table` in
    src/lib/ui/topics/basics.ts. A row's actions are a Kebab given to a DropdownMenu as its trigger, or a Popover in a
    PopoverAnchor: both open in the top layer, so the frame does not cut them, and close when the frame scrolls.
    On a frame too narrow for it the table scrolls sideways: the frame marks the sides it has more on (data-scrolls,
    worked out as it scrolls and changes size) and shows a cue there, and `pin="first"` keeps the rows' names in
    sight. */
export interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  density?: 'regular' | 'compact';
  /** A shown state of a row, for pictures; a live row is selected with TableRow's `selected`. */
  state?: 'default' | 'hover' | 'selected';
  /** Whether the table ends in a total row. Left out, it follows from `totalRow` (ADR-005: a state the component's
      own values decide); given, it only marks the table (data-total), and the row is still `totalRow`. */
  total?: 'false' | 'true';
  /** `first`: the first column (the rows' names, up to 7.5rem) stays while the rest scroll under it. */
  pin?: 'none' | 'first';
  /** The cells of the header row: TableHeads. */
  headerRow?: ReactNode;
  /** The cells of the total row, drawn as the table's tfoot under a line, its figures bold: first a TableCell with
      `header` holding the name (합계), so the row is read as the total, then TableCells. */
  totalRow?: ReactNode;
  /** The rows: TableRows. */
  children?: ReactNode;
}

/** The root is the scrolling frame (div.ui-table-wrap), as in the registry: className goes there (a width or margin
    acts on the frame); the rest goes to the table. */
export function Table({
  density = 'regular',
  state = 'default',
  total,
  pin = 'none',
  headerRow,
  totalRow,
  children,
  className,
  ...rest
}: TableProps) {
  const footed = total ?? (totalRow != null ? 'true' : 'false');
  const frame = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState('');
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const read = () =>
      setMore(
        [
          el.scrollLeft > 1 ? 'start' : '',
          el.scrollLeft + el.clientWidth < el.scrollWidth - 1 ? 'end' : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
    read();
    el.addEventListener('scroll', read, { passive: true });
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    seen?.observe(el);
    if (el.firstElementChild) seen?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', read);
      seen?.disconnect();
    };
  }, []);
  return (
    <div
      ref={frame}
      className={cx('ui-table-wrap', className)}
      {...(pin === 'first' ? { 'data-pin': 'first' } : {})}
      {...(more ? { 'data-scrolls': more } : {})}
    >
      <table className="ui-table" {...dataProps({ density, state, total: footed, pin })} {...rest}>
        {headerRow != null && (
          <thead>
            <tr>{headerRow}</tr>
          </thead>
        )}
        <tbody>{children}</tbody>
        {totalRow != null && (
          <tfoot>
            <tr>{totalRow}</tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** One header cell. As the registry draws it, its label is a button that sorts by the column, with a sort mark. A head
    with no label (a column of row actions or checkboxes) is a plain empty cell with no sort control. */
export interface TableHeadProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  /** A column of numbers: right-aligned. */
  num?: boolean;
  /** The order the rows are sorted by this column, if they are. */
  sort?: 'ascending' | 'descending';
  /** The table is not sorted by this column: the label is words, not a button. */
  plain?: boolean;
  /** Called when the label is pressed; the caller sorts its rows. */
  onSort?: () => void;
  children?: ReactNode;
}

export function TableHead({
  num,
  sort,
  plain,
  onSort,
  onClick,
  children,
  ...rest
}: TableHeadProps) {
  if (children == null || children === '') return <th {...(num ? { 'data-type': 'num' } : {})} />;
  if (plain)
    return (
      <th {...(num ? { 'data-type': 'num' } : {})}>
        <span className="ui-table__label">{children}</span>
      </th>
    );
  return (
    <th {...(num ? { 'data-type': 'num' } : {})} {...(sort ? { 'aria-sort': sort } : {})}>
      <button
        type="button"
        onClick={(e) => {
          onClick?.(e);
          onSort?.();
        }}
        {...rest}
      >
        {children}
      </button>
    </th>
  );
}

/** One row of the table's body. */
export interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  /** The chosen row: drawn as selected and marked aria-selected. */
  selected?: boolean;
  /** A shown state of this row, for pictures. */
  state?: 'default' | 'hover' | 'selected';
  children?: ReactNode;
}

export function TableRow({ selected, state = 'default', children, ...rest }: TableRowProps) {
  const shown = selected ? 'selected' : state;
  return (
    <tr
      {...(shown !== 'default' ? { 'data-state': shown } : {})}
      {...(selected ? { 'aria-selected': true } : {})}
      {...rest}
    >
      {children}
    </tr>
  );
}

/** One cell of a row. */
export interface TableCellProps extends TdHTMLAttributes<HTMLTableCellElement> {
  /** A number: right-aligned, in tabular figures of the text face. */
  num?: boolean;
  /** The row's name (a total row's 합계): a row header, th scope="row", so the row's other cells are read with it.
      Where the row opens its thing, give the name as a link or a `<button type="button">`: it is drawn as the name
      and is what a keyboard reaches. */
  header?: boolean;
  children?: ReactNode;
}

export function TableCell({ num, header, children, ...rest }: TableCellProps) {
  const Cell = header ? 'th' : 'td';
  return (
    <Cell {...(header ? { scope: 'row' } : {})} {...(num ? { 'data-type': 'num' } : {})} {...rest}>
      {children}
    </Cell>
  );
}
