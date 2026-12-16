import { useState } from 'react';
import { ErrorState } from '../../components/error-state/ErrorState';
import { PageHeader } from '../../components/page-header/PageHeader';
import { Spinner } from '../../components/spinner/Spinner';
import { StatRow } from '../../components/stat-row/StatRow';
import { StatTile } from '../../components/stat-tile/StatTile';
import { Table, TableCell, TableHead, TableRow } from '../../components/table/Table';
import { nameOf, pressed, sorted, totals, type Column, type Order } from '../../lib/archive-table';
import type { Archive as ArchiveState } from '../../lib/keeper-types';
import { go } from '../../lib/use-route';
import { notRead, number, reasonWords, timeWords } from '../../lib/words';

const columns: { by: Column; label: string }[] = [
  { by: 'name', label: '프로젝트' },
  { by: 'files', label: '파일' },
  { by: 'read', label: '읽음' },
  { by: 'not_read', label: '읽지 않음' },
];

export function Archive({
  archive,
  error,
}: {
  archive: ArchiveState | null;
  error: string | null;
}) {
  const [order, setOrder] = useState<Order>({ by: 'name', direction: 'ascending' });
  if (error) return <ErrorState cause={error}>자료 현황을 열지 못했습니다.</ErrorState>;
  if (!archive) return <Spinner label="true">자료 현황을 여는 중</Spinner>;
  const { files, read, reasons } = totals(archive.projects);
  return (
    <div className="kt-page">
      <PageHeader
        line={
          archive.built_at
            ? `마지막 업데이트: ${timeWords(archive.built_at)}`
            : '아직 업데이트한 적이 없습니다.'
        }
      >
        자료 현황
      </PageHeader>
      <StatRow role="group" aria-label="파일 수">
        <StatTile label="전체 파일" unit="개">
          {number(files)}
        </StatTile>
        <StatTile label="읽은 파일" unit="개">
          {number(read)}
        </StatTile>
        <StatTile label="읽지 않은 파일" unit="개">
          {number(files - read)}
        </StatTile>
      </StatRow>
      <section className="kt-part">
        <h2>프로젝트</h2>
        <Table
          headerRow={columns.map(({ by, label }) => (
            <TableHead
              key={by}
              num={by !== 'name'}
              {...(order.by === by ? { sort: order.direction } : {})}
              onSort={() => setOrder(pressed(order, by))}
            >
              {label}
            </TableHead>
          ))}
        >
          {sorted(archive.projects, order).map((p) => (
            <TableRow key={p.folder_name}>
              <TableCell header>
                <button type="button" onClick={() => go('archive', p.folder_name)}>
                  {nameOf(p)}
                </button>
              </TableCell>
              <TableCell num>{number(p.counts.files)}</TableCell>
              <TableCell num>{number(p.counts.read)}</TableCell>
              <TableCell num>{number(notRead(p.counts))}</TableCell>
            </TableRow>
          ))}
        </Table>
      </section>
      <section className="kt-part">
        <h2>읽지 않은 이유</h2>
        <Table
          density="compact"
          headerRow={
            <>
              <TableHead plain>이유</TableHead>
              <TableHead plain num>
                파일
              </TableHead>
            </>
          }
        >
          {reasons.map(([why, n]) => (
            <TableRow key={why}>
              <TableCell header>{reasonWords[why]}</TableCell>
              <TableCell num>{number(n)}</TableCell>
            </TableRow>
          ))}
        </Table>
      </section>
    </div>
  );
}
