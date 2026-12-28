import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import '../../lib/ui/topics/search.css';
import type { PassageTarget } from '../../lib/conversation';
import {
  placeOf,
  rowGroups,
  tablesIn,
  type Row,
  type Stretch,
  type Table as TextTable,
} from '../../lib/document-tables';
import { documentWords } from '../../lib/words';
import { Table, TableCell, TableRow } from '../table/Table';
import './DocumentText.css';

/** Rows are drawn this many signs at a time. */
const GROUP = 8_000;
/** Rows within this many signs of the marked place, or of the start, are drawn at once. */
const NEAR = 10_000;

export interface DocumentTextProps {
  text: string;
  /** The bytes of the text to mark and to scroll to. */
  mark: PassageTarget['mark'];
}

interface Shown {
  text: string;
  mark: { from: number; to: number } | null;
}

/** The text of a document with its tables as tables. The text is only ever put in the page as text. */
export const DocumentText = memo(function DocumentText({ text, mark }: DocumentTextProps) {
  const root = useRef<HTMLDivElement>(null);
  const whole = useMemo(() => ({ from: 0, to: text.length, tables: tablesIn(text) }), [text]);
  const shown = useMemo(() => ({ text, mark: mark && placeOf(text, mark) }), [text, mark]);
  useEffect(() => {
    root.current!.querySelector('mark')?.scrollIntoView({ block: 'center' });
  }, [shown]);
  return (
    <div ref={root} className="kt-document">
      <Blocks shown={shown} stretch={whole} />
    </div>
  );
});

function Blocks({ shown, stretch }: { shown: Shown; stretch: Stretch }) {
  const { tables } = stretch;
  return [...tables, null].map((table, i) => (
    <Block
      key={i}
      shown={shown}
      from={tables[i - 1]?.to ?? stretch.from}
      to={table?.from ?? stretch.to}
      table={table}
    />
  ));
}

/** A piece of text without the empty lines at its ends, and the table after it. */
function Block({
  shown,
  from,
  to,
  table,
}: {
  shown: Shown;
  from: number;
  to: number;
  table: TextTable | null;
}) {
  const words = shown.text.slice(from, to).trimEnd();
  const start = from + /^(?:[^\S\n]*(?:\n|<br>))*/.exec(words)![0].length;
  return (
    <>
      {start < from + words.length && (
        <p>
          <Words shown={shown} from={start} to={from + words.length} />
        </p>
      )}
      {table && (
        <Table density="compact">
          {rowGroups(table.rows, GROUP).map((rows, i) => (
            <Rows key={i} shown={shown} rows={rows} />
          ))}
        </Table>
      )}
    </>
  );
}

function Rows({ shown, rows }: { shown: Shown; rows: Row[] }) {
  const near = Math.abs(rows[0]!.from - (shown.mark?.from ?? 0)) < NEAR;
  const [reached, setReached] = useState(false);
  const ahead = useRef<HTMLDivElement>(null);
  const drawn = near || reached;
  useEffect(() => {
    if (drawn) return;
    const seen = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && setReached(true),
      { scrollMargin: '100%' },
    );
    seen.observe(ahead.current!);
    return () => seen.disconnect();
  }, [drawn]);

  if (!drawn)
    return (
      <TableRow>
        <TableCell colSpan={rows[0]!.cells.reduce((n, cell) => n + cell.colSpan, 0)}>
          <div
            ref={ahead}
            className="kt-document__ahead"
            style={{ '--rows': rows.length } as CSSProperties}
          >
            {rows.map((row) => plainWords(shown.text, row)).join('\n')}
          </div>
        </TableCell>
      </TableRow>
    );
  return rows.map((row, i) => (
    <TableRow key={i}>
      {row.cells.map((cell, k) => (
        <TableCell
          key={k}
          header={cell.head}
          scope={cell.head ? 'col' : undefined}
          colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
          rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
        >
          {cell.tables.length ? (
            <Blocks shown={shown} stretch={cell} />
          ) : (
            <Words shown={shown} from={cell.from} to={cell.to} />
          )}
        </TableCell>
      ))}
    </TableRow>
  ));
}

const plainWords = (text: string, row: Row): string =>
  row.cells
    .map((cell) =>
      documentWords(text.slice(cell.from, cell.to).replace(/<\/?(?:table|t[rdh])[^>]*>/g, ' ')),
    )
    .join(' ');

function Words({ shown: { text, mark }, from, to }: { shown: Shown; from: number; to: number }) {
  const start = Math.max(from, mark?.from ?? to);
  const end = Math.min(to, mark?.to ?? to);
  if (!text.slice(start, end).trim()) return documentWords(text.slice(from, to));
  return (
    <>
      {documentWords(text.slice(from, start))}
      <mark className="ui-match-highlight">{documentWords(text.slice(start, end))}</mark>
      {documentWords(text.slice(end, to))}
    </>
  );
}
