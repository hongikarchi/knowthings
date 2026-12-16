/* Template "terms": a few words set out as a table, so that they can be read across. Both documents have it, built
   differently, and both arrangements are kept:
   [A] page 6: three rows; a row is a word, the words it leads to, and a picture at its right (rules over each row).
   [B] the deck's three-word screen: three columns; a column is a word, one accent line and a list of key, text, example.
   Source: [A] build.py:388-396 and page 6; [B] by eye from the screen (no rule of its own survives in the copy).
   Parts: type roles, layout-picture. */
import { Layout, type Picture, type Template } from '../layout/layout';

/** One word: an A3 row (with more cells and a picture) or a 16:9 column (with items of key, text, example). */
interface Term {
  name: string;
  note?: string;
  sub?: string;
  line?: string;
  more?: Term[];
  picture?: Picture;
  items?: string[][];
}

export const terms = {
  id: 'terms',
  name: '낱말 표',
  documents: 'both',
  frames: ['a3', 'wide'],
  mode: function (frame) {
    return frame === 'wide' ? 'dark' : 'light';
  },
  slots: {
    title: "the page's title",
    lead: 'one line',
    heads: 'A3: the small names over the cells of the first row',
    terms:
      'three of { name, note, sub, line, more: [{ name, note, sub, line }], picture: { src } } for A3 (a row), or { name, sub, items: [[key, text, example]] } for 16:9 (a column)',
    joiner: '16:9: a sign between the columns, such as ×',
  },
  sample: function (frame, h) {
    var w = h.words,
      cell = function (): Term {
        return { name: '낱말', note: '뜻풀이', sub: '한마디', line: w.line };
      };
    if (frame === 'wide')
      return {
        title: w.title,
        joiner: '×',
        terms: h.times(3, function () {
          return {
            name: '낱말',
            sub: '낱말의 다섯 갈래',
            items: h.times(5, function () {
              return ['갈래', w.line, '예: 보기'];
            }),
          };
        }),
      };
    return {
      title: w.title,
      lead: w.lead,
      heads: ['바탕', '원칙', '뜻'],
      terms: h.times(3, function () {
        var t = cell();
        t.more = [cell(), cell()];
        t.picture = {};
        return t;
      }),
    };
  },
  body: function (s, frame, h) {
    var e = h.esc;
    if (frame === 'wide')
      return (
        '<div class="template-terms__columns" data-slot="terms">' +
        s.terms
          .map(function (t: Term, i: number) {
            return (
              '<section class="template-terms__column"' +
              (i && s.joiner ? ' data-joiner="' + e(s.joiner) + '"' : '') +
              '><h2 class="layout-title">' +
              e(t.name) +
              '</h2><p class="template-terms__accent">' +
              e(t.sub) +
              '</p><dl>' +
              (t.items || [])
                .map(function (it: string[]) {
                  return (
                    '<dt>' +
                    e(it[0]) +
                    '</dt><dd>' +
                    e(it[1]) +
                    (it[2] ? '<small>' + e(it[2]) + '</small>' : '') +
                    '</dd>'
                  );
                })
                .join('') +
              '</dl></section>'
            );
          })
          .join('') +
        '</div>'
      );
    var cell = function (c: Term, head: string | null) {
      return (
        '<div class="template-terms__cell">' +
        (head ? '<p class="template-terms__head">' + e(head) + '</p>' : '') +
        '<p class="layout-heading">' +
        e(c.name) +
        (c.note ? ' <small>' + e(c.note) + '</small>' : '') +
        '</p>' +
        (c.sub ? '<p class="template-terms__sub">' + e(c.sub) + '</p>' : '') +
        (c.line ? '<p class="layout-text">' + e(c.line) + '</p>' : '') +
        '</div>'
      );
    };
    return (
      '<div class="layout-grid">' +
      s.terms
        .map(function (t: Term, i: number) {
          var rows = 2 * i + 1 + ' / ' + (2 * i + 3);
          return (
            h.slot(
              'term',
              '1 / 9',
              rows,
              [t]
                .concat(t.more || [])
                .map(function (c: Term, j: number) {
                  return cell(c, i === 0 && s.heads ? s.heads[j] : null);
                })
                .join(''),
              { cls: 'template-terms__row' },
            ) + (t.picture ? h.slot('picture', '9 / 13', rows, h.picture(t.picture)) : '')
          );
        })
        .join('') +
      '</div>'
    );
  },
} satisfies Template;
