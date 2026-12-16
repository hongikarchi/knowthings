/* Template "opener": the page that opens a part of the document. Only the A3 document has it (page 05).
   A dark page with a picture behind it; a name and one line in the middle; at the foot a history row that leads up to
   what the document is about: small picture, dot on a line, year, name.
   Source: [A] build.py:449-460 (.hst, .hrow, .hev), :443-447 (the dark page and the shade over its picture); page 05
   for where the name stands.
   Parts: layout-bleed, layout-picture, layout-history (parts.a3.css), type roles title, lead, label. */
import { Layout, type Picture, type Template } from '../layout/layout';

interface HistoryItem extends Picture {
  year?: string;
  name?: string;
  state?: string | null;
}

export const opener = {
  id: 'opener',
  name: '여는 쪽',
  documents: 'a3',
  frames: ['a3'],
  mode: 'dark',
  header: false,
  slots: {
    picture: 'the picture behind the whole page { src }',
    name: 'the name of what this part is about, one line, centred',
    line: 'one line under the name',
    history:
      "up to 10 of { src, year, name, state }: state 'planned' for what is still to come, 'current' for the one the document is about",
  },
  sample: function (frame, h) {
    var w = h.words;
    return {
      picture: {},
      name: w.name,
      line: w.line,
      history: h.times(10, function (i) {
        return {
          year: i < 7 ? String(2008 + i * 2) : '예정',
          name: w.name,
          state: i === 9 ? 'current' : i >= 7 ? 'planned' : null,
        };
      }),
    };
  },
  bleed: function (s, frame, h) {
    return h.picture(s.picture, { slot: 'picture' }) + '<div class="template-opener__shade"></div>';
  },
  body: function (s, frame, h) {
    return (
      '<div class="layout-grid">' +
      h.slot(
        'centre',
        '1 / 13',
        '1 / 5',
        '<div class="template-opener__centre"><h1 class="layout-title" data-slot="name">' +
          h.esc(s.name) +
          '</h1>' +
          '<p class="layout-lead template-opener__line" data-slot="line">' +
          h.esc(s.line) +
          '</p></div>',
      ) +
      h.slot(
        'history',
        '1 / 13',
        '5 / 7',
        '<div class="layout-history" style="--_n:' +
          s.history.length +
          '">' +
          s.history
            .map(function (ev: HistoryItem) {
              return (
                '<div class="layout-history__item"' +
                (ev.state ? ' data-state="' + h.esc(ev.state) + '"' : '') +
                '>' +
                h.picture(ev) +
                '<div class="layout-history__tick"><i></i></div><b class="layout-history__year">' +
                h.esc(ev.year) +
                '</b><span class="layout-history__name">' +
                h.esc(ev.name) +
                '</span></div>'
              );
            })
            .join('') +
          '</div>',
        { cls: 'template-opener__history' },
      ) +
      '</div>'
    );
  },
} satisfies Template;
