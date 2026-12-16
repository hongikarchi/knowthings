/* Template "big-number": a dark stage with one drawing and one figure shown for itself at the lower left, its note
   under it, and the drawing's legend at the lower right. Only the 16:9 deck has it (screens 06-08, 25, 26).
   Source: [B] #title, #counts, #counts strong, #legend, #legend span::before, and their places on a wide window
   (#counts left 96, bottom 100; #legend right 96, bottom 84). The larger figure of screens 25 and 26 is #mxNum strong.
   Parts: the frame's title, layout-number, layout-legend. The drawing is content: the template keeps its place only. */
import { Layout, type Template } from '../layout/layout';

/** One figure of a sheet of figures. */
interface Figure {
  value: string;
  name?: string;
  note?: string;
}

export const bigNumber = {
  id: 'big-number',
  name: '큰 숫자',
  documents: 'wide',
  frames: ['wide'],
  mode: 'dark',
  slots: {
    title: "the page's title, one line",
    diagram:
      'the drawing the page is about (a ring, a chart): given as html; without it a circle marks its place',
    figure:
      "{ value, note, size }: the figure, one or two lines under it; size 'large' for a figure that is the page's subject",
    figures:
      'instead of the drawing and the one figure: 2 to 8 of { value, name, note }, four a row; the page is then a sheet of figures, each a number, what it counts and one line',
    legend:
      "up to five of [name, { kind: 'dot' | 'line', color }]: what the marks of the drawing mean",
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      title: w.title,
      figure: { value: '00', note: '숫자가 세는 것 한 줄\n덧붙이는 둘째 줄' },
      legend: [
        ['범례 하나', { kind: 'dot' }],
        ['범례 둘', { kind: 'dot', color: 'var(--color-ink-3)' }],
        ['범례 셋', { kind: 'dot', color: 'var(--color-accent)' }],
      ],
    };
  },
  body: function (s, frame, h) {
    if (s.figures)
      return (
        '<div class="template-big-number__figures" data-slot="figures">' +
        s.figures
          .map(function (f: Figure) {
            return (
              '<div class="layout-number"><strong class="layout-number__figure">' +
              h.esc(f.value) +
              '</strong>' +
              (f.name ? '<b class="template-big-number__name">' + h.esc(f.name) + '</b>' : '') +
              (f.note ? '<span class="layout-number__note">' + h.esc(f.note) + '</span>' : '') +
              '</div>'
            );
          })
          .join('') +
        '</div>'
      );
    return (
      '<div class="template-big-number__diagram" data-slot="diagram">' +
      (s.diagram || '<i class="template-big-number__ring"></i>') +
      '</div>' +
      '<div class="layout-number template-big-number__figure" data-slot="figure"' +
      (s.figure.size ? ' data-size="' + h.esc(s.figure.size) + '"' : '') +
      '><strong class="layout-number__figure">' +
      h.esc(s.figure.value) +
      '</strong><span class="layout-number__note">' +
      h.esc(s.figure.note) +
      '</span></div>' +
      (s.legend
        ? '<div class="template-big-number__legend" data-slot="legend">' +
          h.legend(s.legend, 'column') +
          '</div>'
        : '')
    );
  },
} satisfies Template;
