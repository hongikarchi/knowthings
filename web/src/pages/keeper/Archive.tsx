import { useState } from 'react';
import { Button } from '../../components/button/Button';
import { SearchBar } from '../../components/search-bar/SearchBar';
import { ErrorState } from '../../components/error-state/ErrorState';
import { PageHeader } from '../../components/page-header/PageHeader';
import { Spinner } from '../../components/spinner/Spinner';
import { StatRow } from '../../components/stat-row/StatRow';
import { StatTile } from '../../components/stat-tile/StatTile';
import { Table, TableCell, TableHead, TableRow } from '../../components/table/Table';
import { nameOf, pressed, sorted, totals, type Column, type Order } from '../../lib/archive-table';
import type { Archive as ArchiveState, UpdateRun } from '../../lib/keeper-types';
import { go } from '../../lib/use-route';
import { archiveDate, notRead, number, reasonWords, timeWords } from '../../lib/words';

const pageSize = 50;

const columns: { by: Column; label: string }[] = [
  { by: 'name', label: '프로젝트' },
  { by: 'files', label: '파일' },
  { by: 'read', label: '읽음' },
  { by: 'not_read', label: '읽지 않음' },
];

export function Archive({
  archive,
  error,
  state,
}: {
  archive: ArchiveState | null;
  error: string | null;
  state?: UpdateRun['state'];
}) {
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const [order, setOrder] = useState<Order>({ by: 'name', direction: 'ascending' });
  if (error) return <ErrorState cause={error}>자료 현황을 열지 못했습니다.</ErrorState>;
  if (!archive) return <Spinner label="true">자료 현황을 여는 중</Spinner>;
  const { files, read, reasons } = totals(archive.projects);
  const query = text.trim().toLowerCase();
  const projects = sorted(
    archive.projects.filter(
      (p) => nameOf(p).toLowerCase().includes(query) || p.folder_name.toLowerCase().includes(query),
    ),
    order,
  );
  return (
    <div className="kt-page">
      <PageHeader
        line={
          [
            archive.read_up_to && archiveDate(archive.read_up_to),
            archive.built_at && `마지막 업데이트 ${timeWords(archive.built_at)}`,
          ]
            .filter(Boolean)
            .join(' · ') || '아직 업데이트한 적이 없습니다.'
        }
      >
        자료 현황
      </PageHeader>
      {(state === 'running' || state === 'stopped') && (
        <div>
          <Button variant="secondary" onClick={() => go('update')}>
            {state === 'running' ? '업데이트 진행 상황 보기' : '멈춘 업데이트 확인'}
          </Button>
        </div>
      )}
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
      {!!archive.partial?.length && (
        <p>읽은 파일 중 {number(archive.partial.length)}개는 일부만 읽었습니다.</p>
      )}
      <section className="kt-part">
        <h2>프로젝트</h2>
        {archive.projects.length > pageSize && (
          <SearchBar
            placeholder="프로젝트 이름이나 폴더 이름"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onClear={() => setText('')}
            resultCount={`${number(projects.length)}개`}
          />
        )}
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
          {projects.slice(0, limit).map((p) => (
            <TableRow key={p.folder_name}>
              <TableCell header>
                <button
                  type="button"
                  onClick={() => (p.folder_name ? go('archive', p.folder_name) : go('outside'))}
                >
                  {nameOf(p)}
                </button>
              </TableCell>
              <TableCell num>{number(p.counts.files)}</TableCell>
              <TableCell num>{number(p.counts.read)}</TableCell>
              <TableCell num>{number(notRead(p.counts))}</TableCell>
            </TableRow>
          ))}
        </Table>
        {limit < projects.length && (
          <Button variant="secondary" size="s" onClick={() => setLimit(limit + pageSize)}>
            프로젝트 더 보기
          </Button>
        )}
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
