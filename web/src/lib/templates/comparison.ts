/* Template "comparison": three or four things side by side, each a column built the same way, drawn to one scale.
   Only the A3 document has it (page 08 with three columns and a picture each, page 12 with four; page 01's lower row
   has the same heads; printed as page 09 of the PDF). The 16:9 variant is derived from the A3 page, not from a
   source page of the deck: the same columns in the same order down a column on the deck's shorter content area
   (744.5 high in place of 949.5), where the drawing and the picture share what the heads and rows leave, half
   each, in place of A3's fixed picture height.
   A column, top down: name, sub-line, one line, the drawing with the names of its marks, key-value rows under a
   rule, a picture. The scale bar stands once, in the first drawing; the legend stands once, at the lead's right.
   Source: pages 08 and 12 (no CSS of their own: the pages are drawn in Figma); DESIGN.md:18-19 (a page takes the
   column count its content divides into), :44 (a figure takes the head step beside its caption), :91 (a page that
   compares at one scale carries the scale bar alone), :124 (keys).
   Parts: layout-heading, layout-label, layout-drawing with the drawing system's marks (layout-draw), layout-keys (parts.a3.css), layout-mark,
   layout-facts, layout-picture, layout-legend. */
import { Layout, type Picture, type Template } from '../layout/layout';

/** One thing compared: a column. */
interface Column {
  name: string;
  sub: string;
  line?: string;
  keys?: string[];
  rows?: [string, string][];
  note?: string;
  picture?: Picture;
}

export const comparison = {
  id: 'comparison',
  name: '나란히 비교',
  documents: 'a3',
  frames: ['a3', 'wide'],
  slots: {
    title: "the page's title",
    lead: 'one line',
    legend: 'one line for all drawings: items of [name, { kind, color, width, style }]',
    columns:
      '3 or 4 of { name, sub, line, keys: [name], rows: [[key, value]], note, picture: { src } }; line, keys, note and picture may be left out, and a column without a picture gives its room to the drawing',
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      title: w.title,
      lead: w.lead,
      legend: [['범례 이름', { kind: 'line', style: 'dashed' }]],
      columns: h.times(3, function () {
        return {
          name: w.name,
          sub: '곳 · 종류',
          line: w.line,
          keys: [w.name, w.name, w.name],
          rows: [
            [w.key, '0,000㎡'],
            [w.key, '0,000㎡'],
          ],
          picture: {},
        };
      }),
    };
  },
  body: function (s, frame, h) {
    var n = s.columns.length;
    return (
      '<div class="layout-grid template-comparison__grid" data-n="' +
      n +
      '" style="--_cols:' +
      n +
      '">' +
      s.columns
        .map(function (c: Column, i: number) {
          return h.slot(
            'column',
            i + 1 + ' / ' + (i + 2),
            '1 / 7',
            '<h2 class="layout-heading" data-slot="name">' +
              h.esc(c.name) +
              '</h2>' +
              '<p class="layout-label template-comparison__sub" data-slot="sub">' +
              h.esc(c.sub) +
              '</p>' +
              (c.line
                ? '<p class="layout-label template-comparison__line" data-slot="line">' +
                  h.esc(c.line) +
                  '</p>'
                : '') +
              '<div class="template-comparison__drawing">' +
              h.drawing({
                slot: 'drawing',
                north: false,
                scale: i === 0,
                inner:
                  c.keys && c.keys.length
                    ? '<ol class="layout-keys template-comparison__keys" data-slot="keys">' +
                      c.keys
                        .map(function (k: string, j: number) {
                          return (
                            '<li class="layout-keys__item">' +
                            h.mark(j + 1, 'sequence') +
                            h.esc(k) +
                            '</li>'
                          );
                        })
                        .join('') +
                      '</ol>'
                    : '',
              }) +
              '</div>' +
              '<div class="template-comparison__rows">' +
              h.facts(c.rows || [], { align: 'start', rules: 'none', slot: 'rows' }) +
              (c.note
                ? '<p class="layout-label template-comparison__note" data-slot="note">' +
                  h.esc(c.note) +
                  '</p>'
                : '') +
              '</div>' +
              (c.picture
                ? '<div class="template-comparison__picture">' +
                  h.picture(c.picture, { slot: 'picture' }) +
                  '</div>'
                : ''),
            { cls: 'template-comparison__column' },
          );
        })
        .join('') +
      '</div>' +
      (s.legend && s.legend.length
        ? '<div class="template-comparison__legend" data-slot="legend">' +
          h.legend(s.legend) +
          '</div>'
        : '')
    );
  },
} satisfies Template;
