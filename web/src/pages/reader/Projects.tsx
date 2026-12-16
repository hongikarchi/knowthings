import { useState } from 'react';
import { ErrorState } from '../../components/error-state/ErrorState';
import { NoSearchResults } from '../../components/no-search-results/NoSearchResults';
import { PageHeader } from '../../components/page-header/PageHeader';
import { SearchBar } from '../../components/search-bar/SearchBar';
import { Table, TableCell, TableHead, TableRow } from '../../components/table/Table';
import { readerApi } from '../../lib/reader-api';
import { useLoaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';

/** What was last searched for, so that coming back from a project finds the list as it was. */
let lastText = '';

export function Projects() {
  const [text, setText] = useState(lastText);
  const words = text.trim();
  const { data, error } = useLoaded(
    async () => (words ? (await readerApi.list_projects({ text: words })).projects : null),
    [words],
  );
  const change = (next: string) => {
    lastText = next;
    setText(next);
  };
  return (
    <div className="kt-page">
      <PageHeader>프로젝트</PageHeader>
      <SearchBar
        autoFocus
        aria-label="프로젝트 이름"
        placeholder="정식 이름이나 사무소에서 부르던 이름"
        value={text}
        onChange={(e) => change(e.target.value)}
        onClear={() => change('')}
        resultCount={words && data ? `${data.length}개` : undefined}
      />
      {error && <ErrorState cause={error}>프로젝트를 찾지 못했습니다.</ErrorState>}
      {words && data?.length === 0 && (
        <NoSearchResults query={words} note="이름의 일부만 넣어도 찾을 수 있습니다.">
          에 맞는 프로젝트가 없습니다.
        </NoSearchResults>
      )}
      {words && !!data?.length && (
        <Table
          headerRow={
            <>
              <TableHead plain>이름</TableHead>
              <TableHead plain>다른 이름</TableHead>
              <TableHead plain>기간</TableHead>
              <TableHead plain>용도</TableHead>
            </>
          }
        >
          {data.map((p) => (
            <TableRow key={p.project_id}>
              <TableCell header>
                <button type="button" onClick={() => go('projects', p.project_id)}>
                  {p.name}
                </button>
              </TableCell>
              <TableCell>{p.aliases.join(', ') || '—'}</TableCell>
              <TableCell>{p.period ?? '—'}</TableCell>
              <TableCell>{p.use ?? '—'}</TableCell>
            </TableRow>
          ))}
        </Table>
      )}
    </div>
  );
}
