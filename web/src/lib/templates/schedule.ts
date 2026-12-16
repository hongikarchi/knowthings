/* Template "schedule": the whole page is one schedule table. Both documents have it.
   Source: [A] perform_pages.py:331-367 (the roomy table) and :1324-1378 (the dense table, page 2 of the second A3
   document); [B] the deck's schedule screen, which is the roomy table unchanged.
   Parts: title, lead, layout-schedule (schedule.css, Layout.h.schedule); or, by the graph slot, layout-lane-graph
   (lane-graph.css, Layout.h.laneGraph): the same frame with lanes in place of rows, for work that was handed between
   parties and attempts that were dropped, which a table of bars cannot show. */
import { Layout, type Template } from '../layout/layout';
import type { Row } from '../layout/schedule';

export const schedule = {
  id: 'schedule',
  name: '일정표',
  documents: 'both',
  frames: ['a3', 'wide'],
  inset: 'document',
  slots: {
    title: "the page's title",
    lead: 'one line: the dates that matter',
    density:
      "'dense' for a table of many rows (bar names at the note step), otherwise the roomy table of a few rows",
    schedule:
      "the table's data, as Layout.h.schedule takes it: cols, years, quarters, months, rows (name, bars, lines, brackets, or a section name), legend, notes",
    graph:
      'in place of the table: a lane graph, as Layout.h.laneGraph takes it (src/lib/layout/lane-graph.ts): first, lanes, phases, events, legend. Lanes are rows, days are columns; it fills the content area',
  },
  sample: function (frame, h) {
    var months = function (from: number, n: number) {
      return h.times(n, function (i) {
        return String(((from - 1 + i) % 12) + 1);
      });
    };
    if (frame === 'wide')
      return {
        title: '전체 일정',
        lead: h.words.lead,
        schedule: {
          cols: 14,
          years: [
            { name: '첫 해', n: 2 },
            { name: '둘째 해', n: 12 },
          ],
          months: months(11, 14).map(function (m) {
            return m + '월';
          }),
          rows: [
            {
              name: '설계',
              bars: [
                { a: 1, n: 1, name: '단계 1', note: '1개월' },
                { a: 2, n: 2, name: '단계 2', note: '2개월', tone: 1 },
                { a: 4, n: 2, name: '단계 3', note: '2개월', tone: 2 },
                { a: 6, n: 1, name: '단계 4', note: '1개월', tone: 3 },
              ],
              lines: [
                { x: 0.8, name: '시작', kind: 'key' },
                { x: 2, name: '보고', level: 1 },
                { x: 4, name: '결정', kind: 'decision', level: 1 },
                { x: 6, name: '보고', level: 1 },
              ],
              brackets: [
                { a: 1, n: 3, name: '앞 묶음' },
                { a: 4, n: 2, name: '뒤 묶음' },
              ],
            },
            {
              name: '감리',
              bars: [{ a: 7, n: 4, name: '단계 5', note: '4개월', tone: 3 }],
              lines: [
                { x: 7, name: '착수', kind: 'key' },
                { x: 11, name: '마침', kind: 'key' },
              ],
            },
          ],
          legend: [
            { name: '보고' },
            { kind: 'decision', name: '결정' },
            { kind: 'key', name: '중요한 날' },
          ],
        },
      };
    var q = ['1분기', '2분기', '3분기', '4분기'],
      rows: Row[] = [{ section: '주요 일정' }];
    (
      [
        [0, 6, 6, 8],
        [3, 5, 8, 6],
        [6, 4, 10, 8],
        [12, 12, 0, 0],
      ] satisfies [number, number, number, number][]
    ).forEach(function (r, i) {
      rows.push({
        name: '일의 이름 ' + (i + 1),
        bars: [{ a: r[0], n: r[1], name: '단계', tone: i % 2 ? 1 : 0 }].concat(
          r[3] ? [{ a: r[2] + (i ? 4 : 0), n: r[3], name: '단계', tone: 3 }] : [],
        ),
        lines: i === 2 ? [{ x: 18, name: '중요한 날', kind: 'key' }] : [],
      });
    });
    rows.push({ section: '허가와 심의' });
    h.times(6, function (i) {
      rows.push({
        name: '절차의 이름 ' + (i + 1),
        state: i > 3 ? 'outside' : null,
        bars: [
          { a: 7 + i * 2, n: 2, name: '작성' },
          { a: 9 + i * 2, n: 3, name: '협의', tone: 3 },
        ],
        lines: [{ x: 12 + i * 2, name: '완료' }],
      });
    });
    return {
      title: '일정 계획',
      lead: h.words.lead,
      density: 'dense',
      schedule: {
        cols: 24,
        years: [
          { name: '첫 해', n: 12 },
          { name: '둘째 해', n: 12 },
        ],
        quarters: q.concat(q).map(function (n) {
          return { name: n, n: 3 };
        }),
        months: months(1, 24),
        rows: rows,
        notes: ['표 아래 붙이는 말이 놓이는 자리입니다.', '표 아래 붙이는 말이 놓이는 자리입니다.'],
      },
    };
  },
  body: function (s, frame, h) {
    return s.graph
      ? h.laneGraph!(s.graph, { slot: 'graph' })
      : h.schedule!(s.schedule, { density: s.density, slot: 'schedule' });
  },
} satisfies Template;
