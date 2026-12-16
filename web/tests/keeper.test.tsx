import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import type { UpdateRun } from '../src/lib/keeper-types';
import { Archive } from '../src/pages/keeper/Archive';
import { Update } from '../src/pages/keeper/Update';

test('archive totals include later pages and files outside projects', () => {
  const projects = Array.from({ length: 300 }, (_, i) => ({
    project: { project_id: i + 1, name: `예제 ${i}` },
    folder_name: `folder${i}`,
    counts: { files: 100, read: 99, not_read: { empty: 1 } },
  }));
  const archive = {
    database_version: 'demo',
    built_at: '2025-05-12T10:30:00',
    read_up_to: '2025-03-01',
    update: null,
    partial: ['folder1/sample.pdf'],
    projects: [
      ...projects,
      { project: null, folder_name: '', counts: { files: 1, read: 1, not_read: {} } },
    ],
  };
  const html = renderToStaticMarkup(<Archive archive={archive} error={null} state="running" />);
  expect(html).toContain('3월 1일까지의 자료 · 마지막 업데이트 2025-05-12 10:30');
  expect(html).toContain('30,001');
  expect(html).toContain('프로젝트 더 보기');
  expect(html).toContain('업데이트 진행 상황 보기');
  expect(html).toContain('1개는 일부만 읽었습니다');
  expect(html).not.toContain('예제 99<');
});

test('the last run can resume, and the result separates partial reads from failures', () => {
  const run = {
    step: 'read' as const,
    files_done: 2,
    files_to_do: 2,
    seconds_left: 0,
    read: 1,
    partial: ['sample.pdf'],
    failed: [{ path: 'empty.txt', why: 'empty' }],
  };
  const render = (data: UpdateRun) =>
    renderToStaticMarkup(<Update update={{ data, error: null, reload: () => {} }} />);
  expect(render({ ...run, state: 'stopped' })).toContain('이어서 업데이트');
  expect(render({ ...run, state: 'running', seconds_left: 90000 })).toContain('1일 1시간 남음');
  const done = render({ ...run, state: 'done' });
  expect(done).toContain('일부만 읽은 파일 1개');
  expect(done).toContain('sample.pdf');
  expect(done).toContain('글자가 없음');
  expect(done).toContain('empty.txt');
});
