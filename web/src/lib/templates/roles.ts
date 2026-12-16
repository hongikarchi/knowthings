/* Template "roles": who does what, in columns. Both documents have it, in two arrangements that both documents use:
   groups   columns of groups; a group is a name over a strong rule and lines of name and text (the office's own
            group takes the accent rule)
   people   columns of roles; a role is a number, a name, a line, a list, and under it a small table of persons
   Source: [A] perform_pages.py:534-563 (TEAM_CSS) and :609-634 (ORG_CSS), pages 3 and 4 of the second A3 document;
   [B] #deck .gcols, .gcol, .dfc and .ocs, .oc (deck.css 751-757, 790-797).
   Parts: layout-lines, layout-facts, type roles. */
import { Layout, type Template } from '../layout/layout';

interface Line {
  name: string;
  text: string;
}
interface Group {
  name: string;
  note?: string;
  own?: boolean;
  lines: Line[];
}
interface Person {
  no?: string;
  name: string;
  sub?: string;
  items?: string[];
  table?: { head: string; line: string; rows: [string, string][] };
}

export const roles = {
  id: 'roles',
  name: '역할 단',
  documents: 'both',
  frames: ['a3', 'wide'],
  inset: 'document',
  slots: {
    title: "the page's title",
    lead: 'one line',
    groups: 'columns of groups: [[{ name, note, own: true, lines: [{ name, text }] }]]',
    people:
      'instead of groups: [{ no, name, sub, items: [..], table: { head, line, rows: [[key, value]] } }]',
  },
  sample: function (frame, h) {
    var w = h.words,
      lines = function (n: number) {
        return h.times(n, function () {
          return { name: '맡는 곳', text: w.line };
        });
      };
    if (frame === 'wide')
      return {
        title: w.title,
        lead: w.lead,
        people: h.times(4, function (i) {
          return {
            no: '0' + (i + 1),
            name: '역할의 이름',
            sub: '맡는 일',
            items: h.times(3, function () {
              return '하는 일 한 줄';
            }),
            table: {
              head: '참여 기간',
              line: '0000.00 – 0000.00',
              rows: [
                ['맡은 사람', '00%'],
                ['맡은 사람', '00%'],
              ],
            },
          };
        }),
      };
    return {
      title: w.title,
      lead: w.lead,
      groups: [
        [{ name: '묶음 이름', note: '설명', own: true, lines: lines(4) }],
        [
          { name: '묶음 이름', note: '설명', lines: lines(2) },
          { name: '묶음 이름', lines: lines(2) },
        ],
        [{ name: '묶음 이름', note: '설명', lines: lines(3) }],
      ],
    };
  },
  body: function (s, frame, h) {
    var e = h.esc;
    if (s.people)
      return (
        '<div class="template-roles__people" data-slot="people" style="--_n:' +
        s.people.length +
        '">' +
        s.people
          .map(function (p: Person, i: number) {
            return (
              '<section class="template-roles__person"' +
              (i === 0 ? ' data-own' : '') +
              '>' +
              (p.no ? '<span class="template-roles__no">' + e(p.no) + '</span>' : '') +
              '<b class="template-roles__role">' +
              e(p.name) +
              '</b>' +
              (p.sub ? '<span class="template-roles__sub">' + e(p.sub) + '</span>' : '') +
              '<ul>' +
              (p.items || [])
                .map(function (x: string) {
                  return '<li>' + e(x) + '</li>';
                })
                .join('') +
              '</ul>' +
              (p.table
                ? '<div class="template-roles__table"><h3>' +
                  e(p.table.head) +
                  '</h3><p>' +
                  e(p.table.line) +
                  '</p>' +
                  h.facts(p.table.rows, { rules: 'none' }) +
                  '</div>'
                : '') +
              '</section>'
            );
          })
          .join('') +
        '</div>'
      );
    return (
      '<div class="template-roles__groups" data-slot="groups" style="--_n:' +
      s.groups.length +
      '">' +
      s.groups
        .map(function (col: Group[]) {
          return (
            '<div class="template-roles__column">' +
            col
              .map(function (g: Group) {
                return (
                  '<section class="template-roles__group"' +
                  (g.own ? ' data-own' : '') +
                  '><h3 class="layout-heading">' +
                  e(g.name) +
                  (g.note ? '<small>' + e(g.note) + '</small>' : '') +
                  '</h3><div class="layout-lines">' +
                  g.lines
                    .map(function (l: Line) {
                      return (
                        '<div class="layout-lines__item"><b class="layout-lines__name">' +
                        e(l.name) +
                        '</b><span class="layout-lines__text">' +
                        e(l.text) +
                        '</span></div>'
                      );
                    })
                    .join('') +
                  '</div></section>'
                );
              })
              .join('') +
            '</div>'
          );
        })
        .join('') +
      '</div>'
    );
  },
} satisfies Template;
