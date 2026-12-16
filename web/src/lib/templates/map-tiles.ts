/* Template "map-tiles": a map on the left and, on the right, small pictures of the places marked on it.
   Only the A3 document has it (page 02; printed as page 03 of the PDF, where the marks stand in one column with
   level leaders). The map is a drawing: this page places its marks, leaders, legend, north arrow and
   scale bar, and draws none of the map.
   Source: page 02 (no CSS of its own: the page is drawn in Figma); DESIGN.md:76-90 (marks on drawings), :111 (numbers
   that tie pictures to a map take the outlined mark), :124 (the legend inside a whole-site map, at its lower right), :44.
   Parts: layout-drawing with the drawing system's marks (layout-draw), layout-mark, layout-number, layout-tiles (parts.a3.css), layout-picture. */
import { Layout, type Picture, type Template } from '../layout/layout';

/** One figure at the map's upper left. */
interface MapNumber {
  figure: string;
  note: string;
}

export const mapTiles = {
  id: 'map-tiles',
  name: '지도와 사진',
  documents: 'a3',
  frames: ['a3'],
  slots: {
    title: "the page's title",
    lead: 'one line',
    map: 'the map, a drawing that fills its box; north arrow, scale bar, legend and leaders are marks of the drawing system (layout helpers)',
    numbers: '2 to 4 of { figure, note }: what the map adds up to, at its upper left',
    marks:
      "{ right: [n], left: [n] }: the tiles' numbers as marks on the map's two edges, each with a leader to its place",
    tiles: '16 pictures { src } in 4 x 4, numbered from 1 in reading order',
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      title: w.title,
      lead: w.lead,
      numbers: h.times(4, function (i) {
        return { figure: i === 2 ? '00.0%' : '0,000㎡', note: w.key };
      }),
      marks: {
        right: h.times(10, function (i) {
          return i + 1;
        }),
        left: h.times(6, function (i) {
          return i + 11;
        }),
      },
      tiles: h.times(16, function () {
        return {};
      }),
    };
  },
  body: function (s, frame, h) {
    function marks(side: string) {
      return (
        '<div class="template-map-tiles__marks" data-side="' +
        side +
        '" data-slot="marks-' +
        side +
        '">' +
        ((s.marks || {})[side] || [])
          .map(function (n: number) {
            return (
              '<span class="template-map-tiles__mark">' +
              h.mark(n, 'sequence') +
              h.draw('leader', { dot: side === 'right' ? 'start' : 'end' }) +
              '</span>'
            );
          })
          .join('') +
        '</div>'
      );
    }
    return (
      '<div class="layout-grid">' +
      h.slot(
        'map',
        '1 / 7',
        '1 / 7',
        h.drawing({
          inner:
            '<div class="template-map-tiles__numbers" data-slot="numbers">' +
            (s.numbers || [])
              .map(function (n: MapNumber) {
                return (
                  '<div><b class="layout-number__figure">' +
                  h.esc(n.figure) +
                  '</b><span class="layout-label template-map-tiles__note">' +
                  h.esc(n.note) +
                  '</span></div>'
                );
              })
              .join('') +
            '</div>' +
            marks('right') +
            marks('left') +
            '<div class="template-map-tiles__legend" data-slot="legend">' +
            h.draw('legend') +
            '</div>',
        }),
      ) +
      h.slot(
        'tiles',
        '7 / 13',
        '1 / 7',
        '<div class="layout-tiles" style="--_n:4">' +
          s.tiles
            .map(function (p: Picture, i: number) {
              return (
                '<div class="layout-tiles__item">' +
                h.picture(p) +
                h.mark(i + 1, 'sequence') +
                '</div>'
              );
            })
            .join('') +
          '</div>',
      ) +
      '</div>'
    );
  },
} satisfies Template;
