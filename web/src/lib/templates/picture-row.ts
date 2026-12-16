/* Template "picture-row": a row of pictures, each with a name, a line and a few key-value lines; a table may stand
   under the row. Both documents have it.
   Source: [A] build.py:398-407 and page 30 (five pictures over a table), pages 4 and 7 (two large pictures);
   [B] the deck's four-picture screens (.rc figures with a numbered name and lines under them).
   Parts: layout-pictures, layout-picture, layout-mark, layout-facts, layout-block-head. */
import { Layout, type Picture, type Template } from '../layout/layout';

interface RowPicture extends Picture {
  mark?: number | string | null;
  name?: string;
  line?: string;
  facts?: [string, string][];
}

export const pictureRow = {
  id: 'picture-row',
  name: '사진 줄',
  documents: 'both',
  frames: ['a3', 'wide'],
  slots: {
    title: "the page's title",
    lead: 'one line',
    pictures:
      '2 to 6 of { src, mark, name, line, facts: [[key, value]] }; mark is the number that ties the picture to the table below',
    keys: "optional: 'long' widens the key column under the pictures, for keys of more than three letters",
    below:
      'optional { head, rows: [[key, value]], columns }: a table under the row; columns 2 sets a long list in two columns, read down the first, then the second. On A3 the pictures then take a fixed height; on 16:9, and without a table, they fill what is left',
  },
  sample: function (frame, h) {
    var w = h.words,
      n = frame === 'wide' ? 4 : 5;
    return {
      title: w.title,
      lead: w.lead,
      pictures: h.times(n, function (i) {
        return {
          mark: i + 1,
          name: w.name,
          line: w.line,
          facts: [
            [w.key, w.value],
            [w.key, w.value],
          ],
        };
      }),
      below:
        frame === 'wide'
          ? null
          : {
              head: w.head,
              rows: h.times(4, function () {
                return [w.key, w.value];
              }),
            },
    };
  },
  body: function (s, frame, h) {
    return (
      '<div class="template-picture-row__body"' +
      (s.below ? ' data-below' : '') +
      '><div class="layout-pictures" data-slot="pictures" style="--_n:' +
      s.pictures.length +
      '">' +
      s.pictures
        .map(function (p: RowPicture) {
          return (
            '<div class="template-picture-row__item">' +
            h.picture(p) +
            '<p class="template-picture-row__name">' +
            (p.mark != null ? h.mark(p.mark) : '') +
            '<span>' +
            h.esc(p.name) +
            '</span></p>' +
            (p.line
              ? '<p class="layout-text template-picture-row__line">' + h.esc(p.line) + '</p>'
              : '') +
            (p.facts
              ? '<div class="template-picture-row__facts">' +
                h.facts(p.facts, {
                  align: 'start',
                  rules: 'none',
                  key: s.keys === 'long' ? '84px' : '47px',
                }) +
                '</div>'
              : '') +
            '</div>'
          );
        })
        .join('') +
      '</div>' +
      (s.below
        ? '<div class="template-picture-row__below" data-slot="below"' +
          (s.below.columns === 2
            ? ' data-columns="2" style="--_rows:' + Math.ceil(s.below.rows.length / 2) + '"'
            : '') +
          '><div class="layout-block-head">' +
          h.esc(s.below.head) +
          '</div>' +
          h.facts(s.below.rows, { align: 'start', key: '261px' }) +
          '</div>'
        : '') +
      '</div>'
    );
  },
} satisfies Template;
