/* Template "phases": what is built in which stage. Only the A3 document has it (page 28).
   Left the site map with a mark for every stage; right of it one band per stage: a picture, and beside it the
   stage's point on a line that runs down through all stages, its head, lines of text and one line of figures.
   The 16:9 variant is derived from the A3 page, not from a source page of the deck: the same map, bands and line on
   the deck's shorter content area (744.5 high in place of 949.5). The bands are lower, so the pictures take three
   columns in place of four (they keep A3's shape, about 7 to 4) and the stages four in place of three; the stage's
   head stands on its band's top line, its point on the head's middle (phases.css).
   Source: page 28 (no CSS of its own: the page is drawn in Figma); DESIGN.md:21 (pictures start and end on row
   edges), :111 (a step of a sequence is the outlined mark), :122 (stages on a progress line are hollow circles).
   Parts: layout-drawing with the drawing system's marks (layout-draw), layout-mark, layout-picture, layout-phase and layout-phase-point
   (parts.a3.css), layout-heading, layout-text. */
import { Layout, type Picture, type Template } from '../layout/layout';

/** One stage: a band beside the map and a numbered mark on it. */
interface Stage {
  name: string;
  picture?: Picture;
  lines?: string[];
  figures?: string;
}

export const phases = {
  id: 'phases',
  name: '단계',
  documents: 'a3',
  frames: ['a3', 'wide'],
  slots: {
    title: "the page's title",
    lead: 'one line',
    map: 'the site map, a drawing that fills its box; north arrow, scale bar and leaders are marks of the drawing system (layout helpers)',
    stages:
      '3 (two rows each) or 2 (three rows each) of { name, picture: { src }, lines: [text], figures }: each stage is also a numbered mark with its name on the map',
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      title: w.title,
      lead: w.lead,
      stages: h.times(3, function (i) {
        return {
          name: i + 1 + '단계 · ' + w.name,
          picture: {},
          lines: [w.body(1), w.body(1), w.body(1)],
          figures: w.key + ' 0,000㎡ · ' + w.key + ' 0,000㎡',
        };
      }),
    };
  },
  body: function (s, frame, h) {
    var n = s.stages.length,
      span = Math.max(1, Math.floor(6 / n)),
      wide = frame === 'wide';
    var pic = wide ? '6 / 9' : '6 / 10',
      stage = wide ? '9 / 13' : '10 / 13';
    return (
      '<div class="layout-grid">' +
      h.slot(
        'map',
        '1 / 6',
        '1 / 7',
        h.drawing({
          inner:
            '<div class="template-phases__marks" data-slot="marks">' +
            s.stages
              .map(function (st: Stage, i: number) {
                return (
                  '<span class="template-phases__mark">' +
                  h.draw('leader', { dot: 'start' }) +
                  h.mark(i + 1, 'sequence') +
                  '<b class="layout-label layout-strong">' +
                  h.esc(st.name) +
                  '</b></span>'
                );
              })
              .join('') +
            '</div>',
        }),
      ) +
      s.stages
        .map(function (st: Stage, i: number) {
          var rows = i * span + 1 + ' / ' + (i * span + span + 1);
          return (
            h.slot('picture', pic, rows, h.picture(st.picture)) +
            h.slot(
              'stage',
              stage,
              rows,
              '<div class="layout-phase"' +
                (i === n - 1 ? ' data-last' : '') +
                '><i class="layout-phase-point"></i>' +
                '<h2 class="layout-heading" data-slot="name">' +
                h.esc(st.name) +
                '</h2>' +
                '<p class="layout-text layout-phase__text" data-slot="lines">' +
                (st.lines || []).map(h.esc).join('<br>') +
                '</p>' +
                (st.figures
                  ? '<p class="layout-text layout-phase__figures" data-slot="figures">' +
                    h.esc(st.figures) +
                    '</p>'
                  : '') +
                '</div>',
            )
          );
        })
        .join('') +
      '</div>'
    );
  },
} satisfies Template;
