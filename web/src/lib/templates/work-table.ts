/* Template "work-table": what is done in each phase, as a table: the phase, the work, what comes out of it, when.
   Both documents have it.
   Source: [A] perform_pages.py:447-468 (PHASES_CSS: one table of four columns, or two tables side by side at a smaller
   step with the period under each name); [B] the deck's phase-table screen, which is [A]'s one table.
   Parts: type roles. */
import { Layout, type Template } from '../layout/layout';

/** One phase: one row of the table. */
interface WorkBlock {
  phase: string;
  name: string;
  work: string[];
  out: string[];
  when?: string[][];
}

export const workTable = {
  id: 'work-table',
  name: '업무 표',
  documents: 'both',
  frames: ['a3', 'wide'],
  inset: 'document',
  slots: {
    title: "the page's title",
    lead: 'one line',
    head: 'the names of the columns: phase, work, outputs, period',
    blocks:
      '[{ phase, name, work: [..], out: [..], when: [[name, length, period]] }]: one row a phase',
    columns:
      "2 sets two tables side by side for a long list (A3): smaller type, the period under the phase's name",
  },
  sample: function (frame, h) {
    var n = frame === 'wide' ? 3 : 4;
    return {
      title: h.words.title,
      lead: h.words.lead,
      head: ['구분', '주요 업무', '주요 산출물', '기간'],
      columns: frame === 'wide' ? 1 : 2,
      blocks: h.times(n, function (i) {
        return {
          phase: '단계 ' + (i + 1),
          name: '단계의 이름',
          work: h.times(3, function () {
            return '하는 일 한 줄';
          }),
          out: ['내는 것', '내는 것'],
          when: [['단계의 이름', '0개월', '0000.00 – 0000.00']],
        };
      }),
    };
  },
  body: function (s, frame, h) {
    var e = h.esc,
      two = s.columns === 2,
      li = function (x: string) {
        return '<li>' + e(x) + '</li>';
      };
    var table = function (blocks: WorkBlock[]) {
      return (
        '<table class="template-work-table__table"><thead><tr>' +
        s.head
          .slice(0, two ? 3 : 4)
          .map(function (x: string) {
            return '<th>' + e(x) + '</th>';
          })
          .join('') +
        '</tr></thead><tbody>' +
        blocks
          .map(function (b: WorkBlock) {
            var when = (b.when || [])
              .map(function (w: string[]) {
                return two
                  ? '<span class="template-work-table__when">' +
                      e(w[1]) +
                      '<br>' +
                      e(w[2]) +
                      '</span>'
                  : '<p><b>' + e(w[0]) + '</b>' + e(w[1]) + '<br>' + e(w[2]) + '</p>';
              })
              .join('');
            return (
              '<tr><th><small>' +
              e(b.phase) +
              '</small>' +
              e(b.name) +
              (two ? when : '') +
              '</th><td><ul>' +
              b.work.map(li).join('') +
              '</ul></td><td><ul data-kind="out">' +
              b.out.map(li).join('') +
              '</ul></td>' +
              (two ? '' : '<td>' + when + '</td>') +
              '</tr>'
            );
          })
          .join('') +
        '</tbody></table>'
      );
    };
    var half = Math.ceil(s.blocks.length / 2);
    return (
      '<div class="template-work-table__body" data-slot="blocks"' +
      (two ? ' data-columns="2"' : '') +
      '>' +
      (two ? table(s.blocks.slice(0, half)) + table(s.blocks.slice(half)) : table(s.blocks)) +
      '</div>'
    );
  },
} satisfies Template;
