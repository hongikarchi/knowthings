import { useState } from 'react';
import { Button } from '../../components/button/Button';
import {
  DateRangePicker,
  type WholeRange,
} from '../../components/date-range-picker/DateRangePicker';
import { ErrorState } from '../../components/error-state/ErrorState';
import { NoFilterResults } from '../../components/no-filter-results/NoFilterResults';
import { PageHeader } from '../../components/page-header/PageHeader';
import { SearchBar } from '../../components/search-bar/SearchBar';
import { Select } from '../../components/select/Select';
import { Table, TableCell, TableHead, TableRow } from '../../components/table/Table';
import { readerApi } from '../../lib/reader-api';
import type { ListQuestionsInput, QuestionEntry } from '../../lib/reader-types';
import { useLoaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';
import { timeWords } from '../../lib/words';
import { RatingTag } from './RatingTag';

interface Filters {
  text: string;
  person: string;
  rating: string;
  range: WholeRange | null;
}
const none: Filters = { text: '', person: '', rating: '', range: null };

/** The text search is the window's own: the contract filters by date, person and rating only. */
export const holds = (e: QuestionEntry, text: string): boolean =>
  [e.question, ...e.sentences.map((s) => s.text)].some((t) =>
    t.toLowerCase().includes(text.trim().toLowerCase()),
  );

export function Questions() {
  const [filters, setFilters] = useState(none);
  const [cleared, setCleared] = useState(0);
  const { text, person, rating, range } = filters;
  const change = (part: Partial<Filters>) => setFilters((f) => ({ ...f, ...part }));
  const people = useLoaded(
    async () => [...new Set((await readerApi.list_questions({})).entries.map((e) => e.person))],
    [],
  );
  const { data, error } = useLoaded(
    () =>
      readerApi.list_questions({
        ...(person ? { person } : {}),
        ...(rating ? { rating: rating as NonNullable<ListQuestionsInput['rating']> } : {}),
        ...(range ?? {}),
      }),
    [person, rating, range],
  );
  const rows = data?.entries.filter((e) => holds(e, text));
  const filtered = filters !== none;
  const clear = () => {
    setFilters(none);
    setCleared((n) => n + 1);
  };
  return (
    <div className="kt-page">
      <PageHeader
        line="사무소 사람들이 물은 질문과 알것이 쓴 답입니다."
        actions={
          filtered && (
            <Button variant="secondary" onClick={clear}>
              조건 지우기
            </Button>
          )
        }
      >
        질문 기록
      </PageHeader>
      <div className="kt-filters">
        <SearchBar
          aria-label="질문과 답에서 찾기"
          placeholder="질문과 답에서 찾기"
          value={text}
          onChange={(e) => change({ text: e.target.value })}
          onClear={() => change({ text: '' })}
        />
        <Select
          aria-label="사람"
          value={person}
          onChange={(v) => change({ person: v })}
          options={[{ value: '', label: '모든 사람' }, ...(people.data ?? [])]}
        />
        <Select
          aria-label="평가"
          value={rating}
          onChange={(v) => change({ rating: v })}
          options={[
            { value: '', label: '모든 평가' },
            { value: 'good', label: '좋은 답' },
            { value: 'bad', label: '나쁜 답' },
            { value: 'none', label: '평가 없음' },
          ]}
        />
        <DateRangePicker
          key={cleared}
          aria-label="기간"
          placeholder="모든 기간"
          onChange={(v) => change({ range: v })}
        />
      </div>
      {error && <ErrorState cause={error}>질문 기록을 열지 못했습니다.</ErrorState>}
      {rows?.length === 0 && (
        <NoFilterResults
          action={
            <Button variant="secondary" size="s" onClick={clear}>
              조건 지우기
            </Button>
          }
        >
          조건에 맞는 질문이 없습니다.
        </NoFilterResults>
      )}
      {!!rows?.length && (
        <Table
          headerRow={
            <>
              <TableHead plain>질문</TableHead>
              <TableHead plain>사람</TableHead>
              <TableHead plain>날짜</TableHead>
              <TableHead plain>평가</TableHead>
            </>
          }
        >
          {rows.map((e) => (
            <TableRow key={e.question_id}>
              <TableCell header>
                <button type="button" onClick={() => go('questions', e.question_id)}>
                  {e.question}
                </button>
              </TableCell>
              <TableCell>{e.person}</TableCell>
              <TableCell className="ui-tabular">{timeWords(e.asked_at)}</TableCell>
              <TableCell>
                <RatingTag rating={e.rating} />
              </TableCell>
            </TableRow>
          ))}
        </Table>
      )}
    </div>
  );
}
