import { useState } from 'react';
import type { ArchiveFile, FilePage } from '../../lib/reader-types';
import { folderOf, reasonWords } from '../../lib/words';
import { Button } from '../button/Button';
import { NoFilterResults } from '../no-filter-results/NoFilterResults';
import { SegmentedControl } from '../segmented-control/SegmentedControl';
import { StatusDot } from '../status-dot/StatusDot';
import { Table, TableCell, TableHead, TableRow } from '../table/Table';
import './FileTable.css';

/** Counts and filters on this screen cover every file, including those on later pages. */
export async function projectFiles(load: (cursor?: string) => Promise<FilePage>) {
  let { files, next_cursor } = await load();
  while (next_cursor !== null) {
    const page = await load(next_cursor);
    files.push(...page.files);
    next_cursor = page.next_cursor;
  }
  return { files };
}

type Shown = 'all' | ArchiveFile['state'];
const pageSize = 200;

export interface FileTableProps {
  files: ArchiveFile[];
  partial?: Set<string>;
  openId?: number | null;
  /** A read file was pressed; its first document is opened. A file that was not read has nothing to open. */
  onOpen: (doc_id: number) => void;
}

/** A project's files: whether each was read, and why not. */
export function FileTable({ files, partial, openId, onOpen }: FileTableProps) {
  const [shown, setShown] = useState<Shown>('all');
  const [limit, setLimit] = useState(pageSize);
  const of = (state: Shown) => files.filter((f) => state === 'all' || f.state === state);
  const rows = of(shown);
  return (
    <div className="kt-files">
      <p className="ui-quiet">알것은 내용을 읽은 파일만 찾아보고 답합니다.</p>
      <SegmentedControl
        size="s"
        aria-label="보일 파일"
        value={shown}
        onChange={(v) => {
          setShown(v as Shown);
          setLimit(pageSize);
        }}
        options={[
          { value: 'all', label: `전체 ${of('all').length}` },
          { value: 'read', label: `읽음 ${of('read').length}` },
          { value: 'not_read', label: `읽지 않음 ${of('not_read').length}` },
        ]}
      />
      {rows.length ? (
        <Table
          headerRow={
            <>
              <TableHead plain>파일</TableHead>
              <TableHead plain>상태</TableHead>
              <TableHead plain>폴더</TableHead>
              <TableHead plain>날짜</TableHead>
            </>
          }
        >
          {rows.slice(0, limit).map((f) => {
            const doc_id = f.doc_ids[0];
            return (
              <TableRow key={f.file_id} selected={doc_id !== undefined && doc_id === openId}>
                <TableCell header>
                  {doc_id === undefined ? (
                    <span className="ui-quiet">{f.name}</span>
                  ) : (
                    <button type="button" onClick={() => onOpen(doc_id)}>
                      {f.name}
                    </button>
                  )}
                </TableCell>
                <TableCell>
                  {f.reason ? (
                    <StatusDot tone="neutral">읽지 않음: {reasonWords[f.reason]}</StatusDot>
                  ) : partial?.has(f.path) ? (
                    <StatusDot tone="warn">일부만 읽음</StatusDot>
                  ) : (
                    <StatusDot tone="ok">읽음</StatusDot>
                  )}
                </TableCell>
                <TableCell>
                  {folderOf(f.path)
                    .split(' › ')
                    .slice(f.project ? 1 : 0)
                    .join(' › ')}
                </TableCell>
                <TableCell className="ui-tabular">{f.date}</TableCell>
              </TableRow>
            );
          })}
        </Table>
      ) : (
        <NoFilterResults>여기에 드는 파일이 없습니다.</NoFilterResults>
      )}
      {limit < rows.length && (
        <Button variant="secondary" size="s" onClick={() => setLimit(limit + pageSize)}>
          파일 더 보기
        </Button>
      )}
    </div>
  );
}
