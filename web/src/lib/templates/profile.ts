/* Template "profile": the office itself: its mark, a few statements and facts, and its record as lists by year.
   Both documents have it.
   Source: [A] perform_pages.py:757-794 (FIRM_CSS: .fm, .fmx, .fmf, .fmr, .fmd), the lower half of page 4 of the second
   A3 document; [B] #deck .prof, .pfs, .pfg (deck.css 798-803): three columns of lists with no rules.
   Parts: type roles. The mark here is the office's own. */
import { Layout, type Template } from '../layout/layout';

interface ProfileList {
  head: string;
  rows: [string, string][];
}

export const profile = {
  id: 'profile',
  name: '회사 소개',
  documents: 'both',
  frames: ['a3', 'wide'],
  inset: 'document',
  slots: {
    title: "the page's title",
    lead: 'A3: one line',
    mark: "the office's mark { src }",
    statements: 'one to three sentences',
    facts: '[[key, value]]',
    address: 'one line',
    lists: 'columns of lists: [[{ head, rows: [[year, text]] }]]',
  },
  sample: function (frame, h) {
    var w = h.words,
      list = function (n: number): ProfileList {
        return {
          head: w.head,
          rows: h.times(n, function (i) {
            return ['20' + String(26 - i).padStart(2, '0'), '한 일의 이름'];
          }),
        };
      };
    return {
      title: '회사 소개',
      lead: frame === 'wide' ? null : w.lead,
      mark: { src: (Layout.furniture.brand || {}).ink },
      statements: ['사무소가 하는 일을 말하는 한 문장.', '사무소가 일하는 방식을 말하는 한 문장.'],
      facts: [
        [w.key, w.value],
        [w.key, w.value],
        [w.key, w.value],
      ],
      address: '주소 한 줄',
      lists: [[list(5), list(4)], [list(10)], [list(6), list(3)]],
    };
  },
  body: function (s, frame, h) {
    var e = h.esc;
    return (
      '<div class="layout-grid">' +
      h.slot(
        'about',
        '1 / 5',
        '1 / 7',
        (s.mark && s.mark.src
          ? '<img class="template-profile__mark" data-slot="mark" src="' +
            e(s.mark.src) +
            '" alt="">'
          : '') +
          '<div class="template-profile__statements" data-slot="statements">' +
          (s.statements || [])
            .map(function (x: string) {
              return '<p>' + e(x) + '</p>';
            })
            .join('') +
          '</div>' +
          (s.facts
            ? '<dl class="template-profile__facts" data-slot="facts">' +
              s.facts
                .map(function (r: [string, string]) {
                  return '<dt>' + e(r[0]) + '</dt><dd>' + e(r[1]) + '</dd>';
                })
                .join('') +
              '</dl>'
            : '') +
          (s.address
            ? '<p class="template-profile__address" data-slot="address">' + e(s.address) + '</p>'
            : ''),
      ) +
      h.slot(
        'lists',
        '5 / 13',
        '1 / 7',
        s.lists
          .map(function (col: ProfileList[]) {
            return (
              '<div class="template-profile__column">' +
              col
                .map(function (l: ProfileList) {
                  return (
                    '<h3>' +
                    e(l.head) +
                    '</h3><dl class="template-profile__list">' +
                    l.rows
                      .map(function (r: [string, string]) {
                        return '<dt>' + e(r[0]) + '</dt><dd>' + e(r[1]) + '</dd>';
                      })
                      .join('') +
                    '</dl>'
                  );
                })
                .join('') +
              '</div>'
            );
          })
          .join(''),
        { cls: 'template-profile__lists', style: '--_n:' + s.lists.length },
      ) +
      '</div>'
    );
  },
} satisfies Template;
