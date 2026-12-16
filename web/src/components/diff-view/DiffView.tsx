import { useState, type HTMLAttributes, type ReactNode } from 'react';
import '../../lib/ui/ui.css';
import '../../lib/ui/topics/code.css';
import { cx, dataProps, uiIcon } from '../../lib/ui/react';
import { Tag } from '../tag/Tag';

/** One line of a change: added, removed, kept, or a run of kept lines left out (its text says how many). */
export interface DiffLine {
  kind: 'add' | 'del' | 'same' | 'gap';
  /** The line's number in the old file (removed and kept lines). */
  old?: number;
  /** The line's number in the new file (added and kept lines). */
  new?: number;
  text: string;
}

/** One file of a change. */
export interface DiffFile {
  path: string;
  /** The file has changes not yet committed: marked with a warn tag in its head. */
  uncommitted?: boolean;
  lines: DiffLine[];
}

/** 바뀐 내용 (Diff view): a change file by file, a head per file (its path and how many lines were added and removed)
    over its numbered lines; a removed line has a minus
    and the danger ground, an added one a plus and the ok ground. Registry: `diff-view` in src/lib/ui/topics/code.ts. */
export interface DiffViewProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Unified lists the lines in one column; split puts the old file at the left and the new at the right. */
  layout?: 'unified' | 'split';
  /** Collapsed starts with the heads only; a head's press folds and opens its file either way. */
  state?: 'default' | 'collapsed';
  files: DiffFile[];
  /** The words of the uncommitted mark. */
  uncommittedLabel?: ReactNode;
  /** What a screen reader hears before an added line. */
  addedLabel?: string;
  /** What a screen reader hears before a removed line. */
  removedLabel?: string;
}

type Words = Record<string, string | undefined>;

const signs: Record<string, string> = { add: '+', del: '-', same: '', gap: '' };
const No = ({ n }: { n?: number }) => <span className="ui-diff-view__no">{n ?? ''}</span>;
const Sign = ({ kind, words }: { kind: string; words: Words }) => (
  <span className="ui-diff-view__sign">
    <span aria-hidden="true">{signs[kind]}</span>
    {words[kind] && <span className="ui-vh">{words[kind]}</span>}
  </span>
);

/** The path in two parts: the folders, cut when the head is narrow, and the file name. */
function Path({ path }: { path: string }) {
  const at = path.lastIndexOf('/') + 1;
  return (
    <span className="ui-diff-view__path">
      {at > 0 && <span className="ui-diff-view__folder">{path.slice(0, at)}</span>}
      <span className="ui-diff-view__name">{path.slice(at)}</span>
    </span>
  );
}

/** How many lines the file's change adds and removes. */
function Count({ lines }: { lines: DiffLine[] }) {
  const of = (kind: DiffLine['kind']) => lines.filter((l) => l.kind === kind).length;
  return (
    <span className="ui-diff-view__count">
      <span data-kind="add">{`+${of('add')}`}</span> <span data-kind="del">{`−${of('del')}`}</span>
    </span>
  );
}
const Text = ({ text }: { text: string }) => <span className="ui-diff-view__text">{text}</span>;
const Gap = ({ line }: { line: DiffLine }) => (
  <div className="ui-diff-view__row" data-kind="gap">
    <Text text={line.text} />
  </div>
);

/** Split rows: a run of removed lines faces the run of added lines that follows it; a kept line faces itself. The
    registry (src/lib/ui/topics/code.ts) pairs them the same way. */
export function splitRows(lines: DiffLine[]): ([DiffLine | null, DiffLine | null] | DiffLine)[] {
  const rows: ([DiffLine | null, DiffLine | null] | DiffLine)[] = [];
  for (let i = 0; i < lines.length;) {
    const l = lines[i]!;
    if (l.kind === 'gap') {
      rows.push(l);
      i++;
    } else if (l.kind === 'same') {
      rows.push([l, l]);
      i++;
    } else {
      const del: DiffLine[] = [];
      const add: DiffLine[] = [];
      while (lines[i]?.kind === 'del') del.push(lines[i++]!);
      while (lines[i]?.kind === 'add') add.push(lines[i++]!);
      for (let k = 0; k < Math.max(del.length, add.length); k++)
        rows.push([del[k] ?? null, add[k] ?? null]);
    }
  }
  return rows;
}

const Half = ({
  line,
  side,
  words,
}: {
  line: DiffLine | null;
  side: 'old' | 'new';
  words: Words;
}) =>
  line ? (
    <span className="ui-diff-view__half" data-kind={line.kind}>
      <No n={line[side]} />
      <Sign kind={line.kind} words={words} />
      <Text text={line.text} />
    </span>
  ) : (
    <span className="ui-diff-view__half" data-kind="none" />
  );

function Lines({ lines, split, words }: { lines: DiffLine[]; split: boolean; words: Words }) {
  if (split)
    return splitRows(lines).map((r, i) =>
      Array.isArray(r) ? (
        <div key={i} className="ui-diff-view__row">
          <Half line={r[0]} side="old" words={words} />
          <Half line={r[1]} side="new" words={words} />
        </div>
      ) : (
        <Gap key={i} line={r} />
      ),
    );
  return lines.map((l, i) =>
    l.kind === 'gap' ? (
      <Gap key={i} line={l} />
    ) : (
      <div key={i} className="ui-diff-view__row" data-kind={l.kind}>
        <No n={l.old} />
        <No n={l.new} />
        <Sign kind={l.kind} words={words} />
        <Text text={l.text} />
      </div>
    ),
  );
}

export function DiffView({
  layout = 'unified',
  state = 'default',
  files,
  uncommittedLabel = '커밋 안 됨',
  addedLabel = '더한 줄',
  removedLabel = '지운 줄',
  className,
  ...rest
}: DiffViewProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className={cx('ui-diff-view', className)} {...dataProps({ layout, state })} {...rest}>
      {files.map((f, i) => {
        const key = `${i}:${f.path}`;
        const isOpen = open[key] ?? state !== 'collapsed';
        return (
          <section key={key} className="ui-diff-view__file">
            <button
              type="button"
              className="ui-diff-view__head"
              aria-expanded={isOpen}
              onClick={() => setOpen((o) => ({ ...o, [key]: !isOpen }))}
            >
              {uiIcon('chevron-right')}
              <Path path={f.path} />
              <Count lines={f.lines} />
              {f.uncommitted && <Tag tone="warn">{uncommittedLabel}</Tag>}
            </button>
            <div className="ui-diff-view__lines" hidden={!isOpen}>
              <Lines
                lines={f.lines}
                split={layout === 'split'}
                words={{ add: addedLabel, del: removedLabel }}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}
