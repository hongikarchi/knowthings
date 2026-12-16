/* Template "bleed": one picture fills the page and a small block of words stands on it. Both documents have it.
   Source: [A] pages 10, 11, 15 and 27 (build.py:443-447 for the dark page and its shade; DESIGN.md:22): title and lead
   in the frame's place, a key drawing and three numbered lines in the left three columns.
   [B] #hero, #heroCap (deck.css 667): a small line, the title and one line at the lower left, on a shade.
   Parts: layout-bleed, layout-picture, layout-drawing with the drawing system's marks (layout-draw), layout-mark, layout-kicker. */
import { Layout, type Template } from '../layout/layout';

/** A numbered place of the key drawing. */
interface BleedMark {
  n: number;
  name: string;
  line: string;
}

export const bleed = {
  id: 'bleed',
  name: '사진 가득',
  documents: 'both',
  frames: ['a3', 'wide'],
  mode: 'dark',
  header: function (frame) {
    return frame !== 'wide';
  },
  slots: {
    picture: 'the picture behind the whole page { src }',
    title: "the page's title",
    lead: 'one line',
    kicker: '16:9: a short line over the title',
    drawing:
      'A3: true leaves the place of a key drawing in white lines; its numbered marks, north arrow and scale bar are marks of the drawing system (layout helpers)',
    marks: 'A3: up to three of { n, name, line }: the numbered places of the drawing',
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      picture: {},
      title: w.title,
      lead: w.lead,
      kicker: frame === 'wide' ? '쪽의 종류' : null,
      drawing: true,
      marks: h.times(3, function (i) {
        return { n: i + 1, name: '곳의 이름', line: w.line };
      }),
    };
  },
  bleed: function (s, frame, h) {
    return (
      h.picture(s.picture, { slot: 'picture' }) +
      '<div class="template-bleed__shade"></div>' +
      (frame === 'wide'
        ? '<div class="template-bleed__caption">' +
          (s.kicker
            ? '<p class="layout-kicker" data-slot="kicker">' + h.esc(s.kicker) + '</p>'
            : '') +
          '<h1 class="layout-title" data-slot="title">' +
          h.esc(s.title) +
          '</h1>' +
          (s.lead ? '<p class="layout-lead" data-slot="lead">' + h.esc(s.lead) + '</p>' : '') +
          '</div>'
        : '')
    );
  },
  body: function (s, frame, h) {
    if (frame === 'wide') return '';
    return (
      '<div class="layout-grid">' +
      (s.drawing ? h.slot('drawing', '1 / 4', '1 / 5', h.drawing({ theme: 'deck-dark' })) : '') +
      h.slot(
        'marks',
        '1 / 4',
        '5 / 7',
        '<ol class="template-bleed__marks">' +
          (s.marks || [])
            .map(function (m: BleedMark) {
              return (
                '<li>' +
                h.mark(m.n, null, null, 'deck-dark') +
                '<b class="layout-strong">' +
                h.esc(m.name) +
                '</b><span>' +
                h.esc(m.line) +
                '</span></li>'
              );
            })
            .join('') +
          '</ol>',
      ) +
      '</div>'
    );
  },
} satisfies Template;
